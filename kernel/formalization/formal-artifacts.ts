import { lstat } from "node:fs/promises";

import { IntentTestError } from "../contracts/errors.ts";
import type {
	FormalArtifactLocation,
	FormalizationResult,
	FormalizationRevision,
	GateResult,
	RecordValue,
	SemanticReviewResult,
	SpecificationCandidateBundle,
	SpecificationFormalizationMetadata,
	SpecificationReviewReceipt,
} from "../contracts/types.ts";
import { readCollaborationState } from "../execution/collaboration.ts";
import {
	createWorkspaceDirectory,
	executionPath,
	readExecutionJson,
	readExecutionText,
	resolveWorkspacePathSafely,
	sha256,
	writeWorkspaceText,
} from "../execution/execution-store.ts";
import { parseYaml, stringifyYaml } from "../serialization/yaml.ts";

const specificationIdPattern = /^spec-[a-z0-9]+(?:-[a-z0-9]+)*$/;

interface FormalizationManifest {
	schemaVersion: "intent-loom.formalization-manifest/v1alpha2";
	specificationId: string;
	title: string;
	currentRevision: "r1";
	sourceExecution: FormalizationRevision["sourceExecution"];
	governance: {
		specificationReview: {
			path: string;
			status: "clear";
			candidateDigest: string;
		};
		semanticReviewResult: {
			path: string;
			status: "clear";
			candidateDigest: string;
		};
		gateResult: {
			path: string;
			status: "passed";
			candidateDigest: string;
		};
		confirmations: Array<{
			id: string;
			summary: string;
			question: string;
			rawAnswer: string;
			affectedRefs: string[];
			issueId: string;
			resolution: string;
			confirmedAt: string;
		}>;
	};
	revisions: FormalizationRevision[];
	remainingStages: ["solution", "delivery", "verification"];
	createdAt: string;
}

function isNotFound(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		error.code === "ENOENT"
	);
}

function requiredText(value: unknown, label: string): string {
	if (typeof value !== "string" || value.trim() === "") {
		throw new IntentTestError(
			"FORMALIZATION_NOT_READY",
			`${label} must be a non-empty string`,
		);
	}
	return value;
}

function requiredFormalizationMetadata(
	candidate: SpecificationCandidateBundle,
): SpecificationFormalizationMetadata {
	const metadata = candidate.formalization;
	if (!metadata || !specificationIdPattern.test(metadata.specificationId)) {
		throw new IntentTestError(
			"INVALID_SPECIFICATION_ID",
			"Feature Candidate formalization.specificationId must use lowercase spec-<slug> form",
		);
	}
	return {
		specificationId: metadata.specificationId,
		title: requiredText(metadata.title, "formalization.title"),
	};
}

async function pathExists(
	workspaceRoot: string,
	path: string,
): Promise<boolean> {
	try {
		await lstat(await resolveWorkspacePathSafely(workspaceRoot, path));
		return true;
	} catch (error) {
		if (isNotFound(error)) return false;
		throw error;
	}
}

function requiredPassedGate(
	raw: RecordValue,
	executionId: string,
	candidateDigest: string,
): GateResult {
	if (
		raw.schemaVersion !== "intent-loom.gate-result/v1alpha1" ||
		raw.executionId !== executionId ||
		raw.status !== "passed" ||
		raw.candidateDigest !== candidateDigest ||
		!Array.isArray(raw.validatorResults)
	) {
		throw new IntentTestError(
			"FORMALIZATION_NOT_READY",
			"Formalization requires a passed GateResult for the current Candidate",
		);
	}
	return raw as unknown as GateResult;
}

function requiredClearSemanticReview(
	raw: RecordValue,
	executionId: string,
	candidateDigest: string,
): SemanticReviewResult {
	if (
		raw.schemaVersion !== "intent-loom.semantic-review-result/v1alpha1" ||
		raw.executionId !== executionId ||
		raw.status !== "clear" ||
		raw.candidateDigest !== candidateDigest ||
		!Array.isArray(raw.issues)
	) {
		throw new IntentTestError(
			"FORMALIZATION_NOT_READY",
			"Formalization requires a clear SemanticReviewResult for the current Candidate",
		);
	}
	return raw as unknown as SemanticReviewResult;
}

function formalArtifactContent(
	kind: FormalArtifactLocation["kind"],
	member: RecordValue,
	executionId: string,
	candidatePath: string,
	candidateDigest: string,
	confirmations: FormalizationManifest["governance"]["confirmations"],
): string {
	const serializedMember = JSON.stringify(member);
	const applicableConfirmations = confirmations.filter(({ id }) =>
		serializedMember.includes(`"${id}"`),
	);
	return stringifyYaml({
		schemaVersion: "intent-loom.formal-artifact/v1alpha1",
		kind,
		source: {
			executionId,
			candidatePath,
			candidateDigest,
		},
		...(applicableConfirmations.length > 0
			? { audit: { confirmations: applicableConfirmations } }
			: {}),
		...member,
	});
}

export async function formalizeSpecificationCandidate(
	workspaceRoot: string,
	executionId: string,
): Promise<FormalizationResult> {
	const request = await readExecutionJson(
		workspaceRoot,
		executionId,
		"request.json",
	);
	if (request.operation !== "feature") {
		throw new IntentTestError(
			"FORMALIZATION_NOT_ALLOWED",
			"Only intent.feature executions may create formal intent/ Artifacts",
		);
	}
	const candidatePath = executionPath(executionId, "candidate.yaml");
	const candidateContent = await readExecutionText(
		workspaceRoot,
		executionId,
		"candidate.yaml",
	);
	const candidateDigest = sha256(candidateContent);
	let candidate: SpecificationCandidateBundle;
	try {
		candidate = parseYaml(candidateContent) as SpecificationCandidateBundle;
	} catch (error) {
		throw new IntentTestError(
			"FORMALIZATION_NOT_READY",
			`Candidate YAML is invalid: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
	const metadata = requiredFormalizationMetadata(candidate);
	const gateResultPath = executionPath(executionId, "gate-result.json");
	const gateResult = requiredPassedGate(
		await readExecutionJson(workspaceRoot, executionId, "gate-result.json"),
		executionId,
		candidateDigest,
	);
	const semanticReviewResultPath = executionPath(
		executionId,
		"semantic-review-result.json",
	);
	const semanticReviewResult = requiredClearSemanticReview(
		await readExecutionJson(
			workspaceRoot,
			executionId,
			"semantic-review-result.json",
		),
		executionId,
		candidateDigest,
	);
	const specificationReviewPath = executionPath(
		executionId,
		"specification-review.json",
	);
	const specificationReview = (await readExecutionJson(
		workspaceRoot,
		executionId,
		"specification-review.json",
	)) as unknown as SpecificationReviewReceipt;
	if (
		specificationReview.schemaVersion !==
			"intent-loom.specification-review/v1alpha1" ||
		specificationReview.executionId !== executionId ||
		specificationReview.status !== "clear" ||
		specificationReview.candidateDigest !== candidateDigest
	) {
		throw new IntentTestError(
			"FORMALIZATION_NOT_READY",
			"Formalization requires a clear Specification Review for the current Candidate",
		);
	}
	const collaboration = await readCollaborationState(
		workspaceRoot,
		executionId,
	);
	const retainedConfirmationIds = new Set(specificationReview.confirmationRefs);
	const confirmations = collaboration.confirmedDecisions
		.filter(({ id }) => retainedConfirmationIds.has(id))
		.map((decision) => ({ ...decision }));

	const basePath = `intent/specifications/${metadata.specificationId}`;
	if (await pathExists(workspaceRoot, basePath)) {
		throw new IntentTestError(
			"SPECIFICATION_ID_CONFLICT",
			`Specification ${metadata.specificationId} already exists; choose a different ID for a new feature or wait for the future intent change operation`,
		);
	}
	const revisionId = "r1" as const;
	const revisionPath = `${basePath}/revisions/${revisionId}`;
	await createWorkspaceDirectory(workspaceRoot, `${revisionPath}/intents`);
	await createWorkspaceDirectory(workspaceRoot, `${revisionPath}/features`);
	await createWorkspaceDirectory(workspaceRoot, `${revisionPath}/contexts`);

	const artifacts: FormalArtifactLocation[] = [];
	const members: Array<{
		kind: FormalArtifactLocation["kind"];
		id: string;
		path: string;
		value: RecordValue;
	}> = [
		{
			kind: "IntentArtifact",
			id: candidate.intent.id,
			path: `${revisionPath}/intents/${candidate.intent.id}.yaml`,
			value: candidate.intent as unknown as RecordValue,
		},
		...candidate.features.map((feature) => ({
			kind: "FeatureArtifact" as const,
			id: feature.id,
			path: `${revisionPath}/features/${feature.id}.yaml`,
			value: feature as unknown as RecordValue,
		})),
		...candidate.contexts.map((context) => ({
			kind: "ContextArtifact" as const,
			id: context.id,
			path: `${revisionPath}/contexts/${context.id}.yaml`,
			value: context as unknown as RecordValue,
		})),
	];
	for (const member of members) {
		const content = formalArtifactContent(
			member.kind,
			member.value,
			executionId,
			candidatePath,
			candidateDigest,
			confirmations,
		);
		await writeWorkspaceText(workspaceRoot, member.path, content);
		artifacts.push({
			kind: member.kind,
			id: member.id,
			path: member.path,
			digest: sha256(content),
		});
	}

	const createdAt =
		typeof request.createdAt === "string"
			? request.createdAt
			: new Date().toISOString();
	const sourceExecution = {
		executionId,
		candidatePath,
		candidateDigest,
	};
	const revision: FormalizationRevision = {
		id: revisionId,
		title: metadata.title,
		sourceExecution,
		artifacts,
		createdAt,
	};
	const manifestPath = `${basePath}/manifest.yaml`;
	const manifest: FormalizationManifest = {
		schemaVersion: "intent-loom.formalization-manifest/v1alpha2",
		specificationId: metadata.specificationId,
		title: metadata.title,
		currentRevision: revisionId,
		sourceExecution,
		governance: {
			specificationReview: {
				path: specificationReviewPath,
				status: "clear",
				candidateDigest: specificationReview.candidateDigest,
			},
			semanticReviewResult: {
				path: semanticReviewResultPath,
				status: "clear",
				candidateDigest: semanticReviewResult.candidateDigest,
			},
			gateResult: {
				path: gateResultPath,
				status: "passed",
				candidateDigest: gateResult.candidateDigest,
			},
			confirmations,
		},
		revisions: [revision],
		remainingStages: ["solution", "delivery", "verification"],
		createdAt,
	};
	await writeWorkspaceText(
		workspaceRoot,
		manifestPath,
		stringifyYaml(manifest),
	);

	return {
		schemaVersion: "intent-loom.formalization-result/v1alpha1",
		executionId,
		specificationId: metadata.specificationId,
		title: metadata.title,
		revisionId,
		candidatePath,
		candidateDigest,
		specificationReviewPath,
		semanticReviewResultPath,
		gateResultPath,
		manifestPath,
		artifacts,
		revisions: [revision],
		remainingStages: ["solution", "delivery", "verification"],
		createdAt,
	};
}
