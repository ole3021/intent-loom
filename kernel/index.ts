import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

import { IntentTestError } from "./contracts/errors.ts";
import type {
	ArtifactSlotDefinition,
	CompleteIntentTestInput,
	CompleteIntentTestResult,
	ExecutionRequestRecord,
	PrepareIntentFeatureResult,
	PrepareIntentTestInput,
	PrepareIntentTestResult,
	SpecificationReviewReceipt,
} from "./contracts/types.ts";
import {
	initializeCollaborationState,
	readCollaborationState,
	retainReferencedConfirmations,
	synchronizePendingQuestions,
} from "./execution/collaboration.ts";
import {
	createExecutionDirectory,
	createExecutionId,
	createRuntimeSnapshot,
	executionPath,
	readExecutionJson,
	readExecutionText,
	writeExecutionJson,
	writeExecutionText,
} from "./execution/execution-store.ts";
import { createModelRequest } from "./execution/model-request.ts";
import {
	loadPreparedSpecificationExecution,
	normalizeIntentInput,
} from "./execution/prepared-execution.ts";
import { evaluateGate } from "./governance/gate-evaluation.ts";
import {
	evaluateSemanticReview,
	semanticIssuesToQuestions,
} from "./governance/semantic-review.ts";
import { loadWorkflowDefinition } from "./resolver/definitions.ts";
import {
	loadAgentResource,
	loadGateContract,
	loadStageContractGraph,
	validateStageSkillPolicy,
	validateStageToolPolicy,
} from "./resolver/resources.ts";

export { IntentTestError } from "./contracts/errors.ts";
export type {
	CompleteIntentTestInput,
	CompleteIntentTestResult,
	IntentInputContent,
	PrepareIntentFeatureResult,
	PrepareIntentTestInput,
	PrepareIntentTestResult,
} from "./contracts/types.ts";
export { loadWorkflowDefinition } from "./resolver/definitions.ts";

function hasSlot(
	slots: ArtifactSlotDefinition[],
	artifactRef: string,
	cardinality: ArtifactSlotDefinition["cardinality"],
): boolean {
	return slots.some(
		(slot) =>
			slot.artifactRef === artifactRef && slot.cardinality === cardinality,
	);
}

async function prepareSpecificationOperation(
	input: PrepareIntentTestInput,
	operation: "test" | "feature",
): Promise<PrepareIntentTestResult | PrepareIntentFeatureResult> {
	const workspaceRoot = resolve(input.workspaceRoot);
	const intentInput = normalizeIntentInput(input.intent);

	const workflow = await loadWorkflowDefinition(workspaceRoot);
	const workflowId = input.workflowId ?? workflow.definition.id;
	if (workflow.definition.id !== workflowId) {
		throw new IntentTestError(
			"WORKFLOW_NOT_FOUND",
			`Expected workflow ${workflowId}, found ${workflow.definition.id}`,
		);
	}
	const routeId =
		input.route ?? (operation === "test" ? "test" : "feature-delivery");
	const route = workflow.definition.routes[routeId];
	if (!route) {
		throw new IntentTestError(
			"ROUTE_NOT_FOUND",
			`Workflow ${workflowId} does not declare route ${routeId}`,
		);
	}
	if (
		(operation === "test" &&
			(route.sequence.length !== 1 || route.sequence[0] !== "specification")) ||
		(operation === "feature" && route.sequence[0] !== "specification")
	) {
		throw new IntentTestError(
			"UNSUPPORTED_SPECIFICATION_ROUTE",
			operation === "test"
				? `Route ${routeId} must contain only specification`
				: `Route ${routeId} must begin with specification`,
		);
	}

	const stage = "specification";
	const binding = workflow.definition.stages[stage];
	if (!binding.stageRef) {
		throw new IntentTestError(
			"MISSING_STAGE_CONTRACT",
			`Stage ${stage} must declare a stageRef`,
		);
	}
	const { stage: stageContract, artifacts } = await loadStageContractGraph(
		workspaceRoot,
		binding.stageRef,
	);
	const agent = await loadAgentResource(workspaceRoot, binding.agentRef);
	const {
		gate,
		candidateArtifact: gateCandidateArtifact,
		memberArtifacts,
	} = await loadGateContract(workspaceRoot, binding.gateRef);
	validateStageSkillPolicy(stageContract, agent);
	validateStageToolPolicy(stageContract, agent);
	if (
		stageContract.definition.id !== stage ||
		gate.definition.stage !== stage
	) {
		throw new IntentTestError(
			"STAGE_BINDING_MISMATCH",
			`Resources bound to ${stage} declare a different stage`,
		);
	}
	if (
		!hasSlot(stageContract.definition.input, "artifact/intent-input", "one") ||
		!hasSlot(
			stageContract.definition.candidateOutput,
			gate.definition.candidate.artifactRef,
			"one",
		)
	) {
		throw new IntentTestError(
			"STAGE_ARTIFACT_MISMATCH",
			`Stage ${stage} Artifact slots must match the candidate-only input and Gate`,
		);
	}
	const candidateArtifact = artifacts.find(
		({ ref }) => ref === gate.definition.candidate.artifactRef,
	);
	const bundleArtifactSlots = candidateArtifact
		? Object.values(candidateArtifact.definition.members).map(
				({ artifactRef, cardinality }) => ({ artifactRef, cardinality }),
			)
		: [];
	const stageFormalOutputSlots = stageContract.definition.formalOutput;
	const memberDigestsMatch = Object.entries(memberArtifacts).every(
		([memberKey, memberArtifact]) => {
			const member = candidateArtifact?.definition.members[memberKey];
			const stageArtifact = artifacts.find(
				({ ref }) => ref === member?.artifactRef,
			);
			return stageArtifact?.digest === memberArtifact.digest;
		},
	);
	if (
		!candidateArtifact ||
		candidateArtifact.digest !== gateCandidateArtifact.digest ||
		candidateArtifact.definition.kind !== gate.definition.candidate.kind ||
		!memberDigestsMatch
	) {
		throw new IntentTestError(
			"UNSUPPORTED_TEST_GATE",
			"Test gate must validate the declared agent output",
		);
	}
	if (gate.definition.approval.required) {
		throw new IntentTestError(
			"UNSUPPORTED_TEST_GATE",
			"Candidate-only test does not support approval-required gates",
		);
	}
	if (gate.definition.apply.enabled) {
		throw new IntentTestError(
			"UNSUPPORTED_TEST_GATE",
			"Candidate-only test cannot use an Apply-enabled gate",
		);
	}
	if (
		bundleArtifactSlots.length !== stageFormalOutputSlots.length ||
		bundleArtifactSlots.some(
			({ artifactRef, cardinality }) =>
				!hasSlot(stageFormalOutputSlots, artifactRef, cardinality),
		)
	) {
		throw new IntentTestError(
			"STAGE_ARTIFACT_MISMATCH",
			`Bundle members must match Stage ${stage} formal outputs`,
		);
	}

	const executionId = createExecutionId();
	await createExecutionDirectory(workspaceRoot, executionId);
	const request: ExecutionRequestRecord = {
		schemaVersion: "intent-loom.execution-request/v1alpha3",
		executionId,
		idempotencyKey: randomUUID(),
		operation,
		workflow: {
			id: workflow.definition.id,
			path: workflow.path,
		},
		route: routeId,
		stage,
		intentInput,
		interactionMode: "review-first",
		createdAt: new Date().toISOString(),
	};
	const snapshot = createRuntimeSnapshot(workflow, [
		agent,
		...agent.capabilityManifests,
		gate,
		stageContract,
		...artifacts,
	]);
	const modelRequestPath = executionPath(executionId, "model-request.md");
	const candidatePath = executionPath(executionId, "candidate.yaml");
	const specificationReviewPath = executionPath(
		executionId,
		"specification-review.json",
	);

	await writeExecutionJson(workspaceRoot, executionId, "request.json", request);
	await writeExecutionJson(
		workspaceRoot,
		executionId,
		"snapshot.json",
		snapshot,
	);
	await initializeCollaborationState(workspaceRoot, executionId);
	await writeExecutionText(
		workspaceRoot,
		executionId,
		"model-request.md",
		createModelRequest({
			executionId,
			stage,
			intentInput,
			candidatePath,
			operation,
			instructions: agent.definition.instructions,
		}),
	);

	const prepared: PrepareIntentTestResult = {
		status: "prepared",
		executionId,
		route: routeId,
		stage,
		modelRequestPath,
		candidatePath,
		specificationReviewPath,
		completeCommand: `bun run intent:${operation} complete --execution ${executionId}`,
	};
	return operation === "feature"
		? {
				...prepared,
				operation: "feature",
				remainingStages: ["solution", "delivery", "verification"],
			}
		: prepared;
}

export async function prepareIntentTest(
	input: PrepareIntentTestInput,
): Promise<PrepareIntentTestResult> {
	return prepareSpecificationOperation(
		input,
		"test",
	) as Promise<PrepareIntentTestResult>;
}

export async function prepareIntentFeature(
	input: PrepareIntentTestInput,
): Promise<PrepareIntentFeatureResult> {
	return prepareSpecificationOperation(
		input,
		"feature",
	) as Promise<PrepareIntentFeatureResult>;
}

export async function validatePreparedSpecificationCandidate(
	input: CompleteIntentTestInput,
	expectedOperation?: "test" | "feature",
): Promise<CompleteIntentTestResult> {
	const { workspaceRoot, request } = await loadPreparedSpecificationExecution(
		input,
		expectedOperation,
	);

	const workflow = await loadWorkflowDefinition(workspaceRoot);
	const { gate, candidateArtifact, memberArtifacts } = await loadGateContract(
		workspaceRoot,
		workflow.definition.stages.specification.gateRef,
	);
	if (gate.definition.approval.required) {
		throw new IntentTestError(
			"UNSUPPORTED_TEST_GATE",
			"Candidate-only test does not support approval-required gates",
		);
	}
	if (gate.definition.apply.enabled) {
		throw new IntentTestError(
			"UNSUPPORTED_TEST_GATE",
			"Candidate-only test cannot use an Apply-enabled gate",
		);
	}

	const candidateContent = await readExecutionText(
		workspaceRoot,
		input.executionId,
		"candidate.yaml",
	);
	const collaboration = await readCollaborationState(
		workspaceRoot,
		input.executionId,
	);
	let specificationReview: SpecificationReviewReceipt;
	try {
		specificationReview = (await readExecutionJson(
			workspaceRoot,
			input.executionId,
			"specification-review.json",
		)) as unknown as SpecificationReviewReceipt;
	} catch {
		specificationReview = {
			schemaVersion: "intent-loom.specification-review/v1alpha1",
			executionId: input.executionId,
			candidateDigest: "",
			profile: "standard",
			reviewPasses: [],
			status: "clarification-required",
			criterionChecks: [],
			semanticIssues: [
				{
					id: "REVIEW-MISSING",
					code: "MISSING_REVIEW",
					message: "Independent Specification Review has not been recorded",
					affectedRefs: ["specification-review"],
				},
			],
			groundingIssues: [],
			questions: [],
			confirmationRefs: [],
			skillRefs: [],
			createdAt: new Date().toISOString(),
		};
	}
	const specificationReviewPath = executionPath(
		input.executionId,
		"specification-review.json",
	);
	const semanticReviewResult = await evaluateSemanticReview({
		workspaceRoot,
		executionId: input.executionId,
		candidateContent,
		collaboration,
		review: specificationReview,
	});
	await writeExecutionJson(
		workspaceRoot,
		input.executionId,
		"semantic-review-result.json",
		semanticReviewResult,
	);
	const semanticReviewResultPath = executionPath(
		input.executionId,
		"semantic-review-result.json",
	);
	if (semanticReviewResult.status !== "clear") {
		const questions = semanticIssuesToQuestions(semanticReviewResult.issues);
		await synchronizePendingQuestions(
			workspaceRoot,
			input.executionId,
			questions,
		);
		if (semanticReviewResult.status === "failed") {
			return {
				status: "semantic-review-failed",
				executionId: input.executionId,
				executionStatus: "BLOCKED",
				candidatePath: executionPath(input.executionId, "candidate.yaml"),
				specificationReviewPath,
				specificationReview,
				semanticReviewResultPath,
				semanticReviewResult,
				pendingAction: {
					kind: "revise-semantic-review",
					message:
						"Revise the malformed semanticReview or confirmation references, then validate again.",
				},
			};
		}
		return {
			status: "clarification-required",
			executionId: input.executionId,
			executionStatus: "WAITING_FOR_CLARIFICATION",
			candidatePath: executionPath(input.executionId, "candidate.yaml"),
			specificationReviewPath,
			specificationReview,
			semanticReviewResultPath,
			semanticReviewResult,
			pendingAction: {
				kind: "answer-clarification",
				message:
					"Answer the persisted clarification questions, revise the Candidate, and validate again.",
			},
		};
	}
	await synchronizePendingQuestions(workspaceRoot, input.executionId, []);
	const gateResult = evaluateGate({
		executionId: input.executionId,
		stage: "specification",
		request,
		candidateContent,
		gate: gate.definition,
		candidateArtifact,
		memberArtifacts,
		collaboration,
		specificationReview,
	});
	await writeExecutionJson(
		workspaceRoot,
		input.executionId,
		"gate-result.json",
		gateResult,
	);

	const passed = gateResult.status === "passed";
	if (passed) {
		await retainReferencedConfirmations(
			workspaceRoot,
			input.executionId,
			specificationReview.confirmationRefs,
		);
	}
	return {
		status: passed ? "candidate-ready" : "blocked",
		executionId: input.executionId,
		executionStatus: passed ? "PENDING" : "BLOCKED",
		candidatePath: executionPath(input.executionId, "candidate.yaml"),
		specificationReviewPath,
		specificationReview,
		semanticReviewResultPath,
		semanticReviewResult,
		gateResultPath: executionPath(input.executionId, "gate-result.json"),
		gateResult,
		pendingAction: passed
			? {
					kind: "review-candidate",
					message:
						request.operation === "feature"
							? "Candidate validated and ready for Specification formalization."
							: "Candidate validated. Test flow stops before Approval and Apply.",
				}
			: {
					kind: "revise-candidate",
					message:
						"Revise the candidate from validator errors and run complete again.",
				},
	};
}

export async function completeIntentTest(
	input: CompleteIntentTestInput,
): Promise<CompleteIntentTestResult> {
	return validatePreparedSpecificationCandidate(input, "test");
}
