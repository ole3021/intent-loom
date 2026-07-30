import { afterEach, describe, expect, test } from "bun:test";
import {
	cp,
	mkdtemp,
	readdir,
	readFile,
	rename,
	rm,
	stat,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type {
	CandidateValidationResult,
	CompleteIntentTestResult,
	IntentInputContent,
	SpecificationCandidateBundle,
} from "../kernel/contracts/types.ts";
import {
	completeIntentTest,
	IntentTestError,
	loadWorkflowDefinition,
	prepareIntentTest,
} from "../kernel/index.ts";
import { writeCandidate, writeSpecificationReview } from "../tools/index.ts";
import {
	richIntentInput,
	validSpecificationCandidate,
	validSpecificationReviewSubmission,
} from "./specification-fixtures.ts";

const temporaryWorkspaces: string[] = [];

async function fixtureWorkspace(): Promise<string> {
	const workspaceRoot = await mkdtemp(join(tmpdir(), "intent-loom-test-"));
	temporaryWorkspaces.push(workspaceRoot);
	await cp(join(process.cwd(), "catalog"), join(workspaceRoot, "catalog"), {
		recursive: true,
	});
	await cp(join(process.cwd(), "agents"), join(workspaceRoot, "agents"), {
		recursive: true,
	});
	await cp(join(process.cwd(), "skills"), join(workspaceRoot, "skills"), {
		recursive: true,
	});
	await cp(join(process.cwd(), "tools"), join(workspaceRoot, "tools"), {
		recursive: true,
	});
	return workspaceRoot;
}

async function prepareCandidate(
	workspaceRoot: string,
	intent: string | IntentInputContent = richIntentInput,
): Promise<{
	prepared: Awaited<ReturnType<typeof prepareIntentTest>>;
	candidate: SpecificationCandidateBundle;
}> {
	const prepared = await prepareIntentTest({
		workspaceRoot,
		intent,
		workflowId: "feature-delivery",
		route: "test",
	});
	const normalizedInput =
		typeof intent === "string" ? { originalRequest: intent } : intent;
	return {
		prepared,
		candidate: validSpecificationCandidate(
			prepared.executionId,
			normalizedInput,
		),
	};
}

async function writeAndComplete(
	workspaceRoot: string,
	prepared: Awaited<ReturnType<typeof prepareIntentTest>>,
	candidate: SpecificationCandidateBundle,
): Promise<CompleteIntentTestResult> {
	await writeCandidate({
		workspaceRoot,
		executionId: prepared.executionId,
		stageId: "specification",
		candidateContent: Bun.YAML.stringify(candidate),
	});
	await writeSpecificationReview({
		workspaceRoot,
		executionId: prepared.executionId,
		stageId: "specification",
		review: validSpecificationReviewSubmission(candidate),
	});
	return completeIntentTest({
		workspaceRoot,
		executionId: prepared.executionId,
	});
}

function validatorErrors(
	result: CompleteIntentTestResult,
	id: string,
): string[] {
	const validation = requireValidationResult(result);
	return (
		validation.gateResult.validatorResults.find(
			(validator) => validator.id === id,
		)?.errors ?? []
	);
}

function requireValidationResult(
	result: CompleteIntentTestResult,
): CandidateValidationResult {
	if (
		result.status === "clarification-required" ||
		result.status === "semantic-review-failed"
	) {
		throw new Error("Expected deterministic Gate validation");
	}
	return result;
}

afterEach(async () => {
	await Promise.all(
		temporaryWorkspaces
			.splice(0)
			.map((path) => rm(path, { recursive: true, force: true })),
	);
});

describe("intent test workflow", () => {
	test("loads the declared single-stage test route", async () => {
		const workflow = await loadWorkflowDefinition(process.cwd());
		expect(workflow.definition.routes.test.sequence).toEqual(["specification"]);
		expect(workflow.definition.stages.specification).toEqual({
			stageRef: "stage/specification",
			agentRef: "agent/specifier",
			gateRef: "gate/specification",
		});
		expect("revision" in workflow.definition).toBeFalse();
	});

	test("validates one INT with many FEA and CTX without Apply", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared, candidate } = await prepareCandidate(workspaceRoot);
		candidate.formalization = undefined;
		const completed = await writeAndComplete(
			workspaceRoot,
			prepared,
			candidate,
		);
		const request = JSON.parse(
			await readFile(
				join(
					workspaceRoot,
					".loom",
					"executions",
					prepared.executionId,
					"request.json",
				),
				"utf8",
			),
		);
		const snapshot = JSON.parse(
			await readFile(
				join(
					workspaceRoot,
					".loom",
					"executions",
					prepared.executionId,
					"snapshot.json",
				),
				"utf8",
			),
		);

		expect(completed.status).toBe("candidate-ready");
		expect(completed.executionStatus).toBe("PENDING");
		expect(requireValidationResult(completed).gateResult.status).toBe("passed");
		expect(completed.pendingAction.kind).toBe("review-candidate");
		expect(request.schemaVersion).toBe(
			"intent-loom.execution-request/v1alpha3",
		);
		expect(request.operation).toBe("test");
		expect(request.intentInput).toEqual(richIntentInput);
		expect(request).not.toHaveProperty("intent");
		expect(snapshot.workflow).toEqual(
			expect.objectContaining({
				ref: "feature-delivery",
				path: "catalog/workflows/feature-delivery.yaml",
			}),
		);
		expect(
			snapshot.resources.map(
				({ ref, path }: { ref: string; path: string }) => ({ ref, path }),
			),
		).toEqual([
			{
				ref: "agent/specifier",
				path: "agents/specifier.md",
			},
			{
				ref: "manifest/skills",
				path: "skills/manifest.yaml",
			},
			{
				ref: "manifest/tools",
				path: "tools/manifest.yaml",
			},
			{
				ref: "gate/specification",
				path: "catalog/gates/specification.yaml",
			},
			{
				ref: "stage/specification",
				path: "catalog/stages/specification.yaml",
			},
			{
				ref: "artifact/intent-input",
				path: "catalog/artifacts/intent-input.yaml",
			},
			{
				ref: "artifact/specification-candidate-bundle",
				path: "catalog/artifacts/specification-candidate-bundle.yaml",
			},
			{
				ref: "artifact/intent",
				path: "catalog/artifacts/intent.yaml",
			},
			{
				ref: "artifact/feature",
				path: "catalog/artifacts/feature.yaml",
			},
			{
				ref: "artifact/context",
				path: "catalog/artifacts/context.yaml",
			},
		]);
		const executionFiles = await readdir(
			join(workspaceRoot, ".loom", "executions", prepared.executionId),
		);
		expect(executionFiles.some((name) => name.endsWith(".tmp"))).toBeFalse();
		await expect(stat(join(workspaceRoot, "loom"))).rejects.toThrow();
		await expect(stat(join(workspaceRoot, "intent"))).rejects.toThrow();
	});

	test("preserves the original string IntentInput without trimming", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const originalRequest = "  Create a task exactly as written.\n";
		const { prepared, candidate } = await prepareCandidate(
			workspaceRoot,
			originalRequest,
		);
		const completed = await writeAndComplete(
			workspaceRoot,
			prepared,
			candidate,
		);
		const request = JSON.parse(
			await readFile(
				join(
					workspaceRoot,
					".loom",
					"executions",
					prepared.executionId,
					"request.json",
				),
				"utf8",
			),
		);

		expect(completed.status).toBe("candidate-ready");
		expect(request.intentInput).toEqual({ originalRequest });
	});

	test("accepts empty features with an explicit reason", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared, candidate } = await prepareCandidate(workspaceRoot);
		candidate.features = [];
		candidate.featureAbsenceReason =
			"The confirmed intent has no independently deliverable Feature yet.";
		for (const context of candidate.contexts) context.appliesTo = ["product"];
		const remainingRefs = new Set(
			candidate.contexts.flatMap((context) =>
				context.rules.map(({ id }) => id),
			),
		);
		for (const entry of candidate.grounding.entries) {
			entry.affectedRefs = entry.affectedRefs.filter((ref) =>
				remainingRefs.has(ref),
			);
		}

		const completed = await writeAndComplete(
			workspaceRoot,
			prepared,
			candidate,
		);

		expect(completed.status).toBe("candidate-ready");
		expect(requireValidationResult(completed).gateResult.status).toBe("passed");
	});

	test("accepts empty contexts with an explicit reason", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared, candidate } = await prepareCandidate(workspaceRoot);
		candidate.contexts = [];
		candidate.contextAbsenceReason =
			"No confirmed cross-feature condition or direction was supplied.";
		const remainingRefs = new Set(
			candidate.features.flatMap((feature) => [
				...feature.requirements.map(({ id }) => id),
				...feature.rules.map(({ id }) => id),
			]),
		);
		for (const entry of candidate.grounding.entries) {
			entry.affectedRefs = entry.affectedRefs.filter((ref) =>
				remainingRefs.has(ref),
			);
		}

		const completed = await writeAndComplete(
			workspaceRoot,
			prepared,
			candidate,
		);

		expect(completed.status).toBe("candidate-ready");
		expect(requireValidationResult(completed).gateResult.status).toBe("passed");
	});

	test("blocks missing, blank, or contradictory absence reasons", async () => {
		const missingWorkspace = await fixtureWorkspace();
		const missing = await prepareCandidate(missingWorkspace);
		missing.candidate.features = [];
		for (const context of missing.candidate.contexts) {
			context.appliesTo = ["product"];
		}
		const missingResult = await writeAndComplete(
			missingWorkspace,
			missing.prepared,
			missing.candidate,
		);

		const blankWorkspace = await fixtureWorkspace();
		const blank = await prepareCandidate(blankWorkspace);
		blank.candidate.contexts = [];
		blank.candidate.contextAbsenceReason = " ";
		const blankResult = await writeAndComplete(
			blankWorkspace,
			blank.prepared,
			blank.candidate,
		);

		const contradictoryWorkspace = await fixtureWorkspace();
		const contradictory = await prepareCandidate(contradictoryWorkspace);
		contradictory.candidate.contextAbsenceReason =
			"This field must not coexist with Context entries.";
		const contradictoryResult = await writeAndComplete(
			contradictoryWorkspace,
			contradictory.prepared,
			contradictory.candidate,
		);

		expect(validatorErrors(missingResult, "candidate-contract")).toContain(
			"featureAbsenceReason is required when features is empty",
		);
		expect(validatorErrors(blankResult, "candidate-contract")).toContain(
			"contextAbsenceReason is required when contexts is empty",
		);
		expect(
			validatorErrors(contradictoryResult, "candidate-contract"),
		).toContain(
			"contextAbsenceReason must be absent when contexts is not empty",
		);
	});

	test("blocks malformed Acceptance Criteria and bad Rule refs", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared, candidate } = await prepareCandidate(workspaceRoot);
		const criterion = candidate.features[0]?.acceptanceCriteria[0];
		if (!criterion) throw new Error("fixture criterion is missing");
		criterion.statement = "";
		criterion.verifies = ["FEA-001-R99"];

		const completed = await writeAndComplete(
			workspaceRoot,
			prepared,
			candidate,
		);
		const errors = validatorErrors(completed, "reference-integrity");

		expect(completed.status).toBe("blocked");
		expect(errors).toContain(
			"features[0].acceptanceCriteria[0].statement is required",
		);
		expect(errors).toContain(
			"features[0].acceptanceCriteria[0].verifies references unknown Rule FEA-001-R99",
		);
		expect(errors).toContain(
			"features[0].rules FEA-001-R01 has no Acceptance Criterion",
		);
	});

	test("blocks a Feature with no Acceptance Criteria", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared, candidate } = await prepareCandidate(workspaceRoot);
		const feature = candidate.features[0];
		if (!feature) throw new Error("fixture must include a Feature");
		feature.acceptanceCriteria = [];

		const completed = await writeAndComplete(
			workspaceRoot,
			prepared,
			candidate,
		);

		expect(completed.status).toBe("blocked");
		expect(requireValidationResult(completed).gateResult.status).toBe("failed");
		expect(validatorErrors(completed, "candidate-contract")).toContain(
			"features[0].acceptanceCriteria must be a non-empty array",
		);
	});

	test("blocks invalid Context strength and Verification form", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared, candidate } = await prepareCandidate(workspaceRoot);
		const rule = candidate.contexts[0]?.rules[0];
		const criterion = candidate.contexts[0]?.verificationCriteria[0];
		if (!rule || !criterion) throw new Error("fixture Context is missing");
		(rule as { strength: string }).strength = "required";
		(criterion as { form: string }).form = "automated-test";

		const completed = await writeAndComplete(
			workspaceRoot,
			prepared,
			candidate,
		);
		const errors = validatorErrors(completed, "reference-integrity");

		expect(completed.status).toBe("blocked");
		expect(errors).toContain(
			"contexts[0].rules[0].strength must be must, should, or preference",
		);
		expect(errors).toContain(
			"contexts[0].verificationCriteria[0].form must be scenario, measure, review, experience, or contract",
		);
	});

	test("blocks malformed Verification Criteria and bad Context Rule refs", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared, candidate } = await prepareCandidate(workspaceRoot);
		const criterion = candidate.contexts[1]?.verificationCriteria[0];
		if (!criterion) throw new Error("fixture Context criterion is missing");
		criterion.verifies = ["CTX-002-R99"];
		criterion.expectedOutcome = "";

		const completed = await writeAndComplete(
			workspaceRoot,
			prepared,
			candidate,
		);
		const errors = validatorErrors(completed, "reference-integrity");

		expect(completed.status).toBe("blocked");
		expect(errors).toContain(
			"contexts[1].verificationCriteria[0].verifies references unknown Rule CTX-002-R99",
		);
		expect(errors).toContain(
			"contexts[1].verificationCriteria[0].expectedOutcome is required",
		);
		expect(errors).toContain(
			"contexts[1].rules CTX-002-R01 has no Verification Criterion",
		);
	});

	test("blocks Intent and applicability ref mismatches", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared, candidate } = await prepareCandidate(workspaceRoot);
		const feature = candidate.features[0];
		const context = candidate.contexts[0];
		if (!feature || !context) {
			throw new Error("fixture must include a Feature and Context");
		}
		feature.intentRef = "INT-999";
		context.appliesTo = ["FEA-999"];

		const completed = await writeAndComplete(
			workspaceRoot,
			prepared,
			candidate,
		);

		expect(validatorErrors(completed, "reference-integrity")).toContain(
			"features[0].intentRef must match intent.id",
		);
		expect(validatorErrors(completed, "reference-integrity")).toContain(
			"contexts[0].appliesTo references unknown Feature FEA-999",
		);
	});

	test("blocks a Candidate that changes the source IntentInput", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared, candidate } = await prepareCandidate(workspaceRoot);
		candidate.sourceIntentInput.originalRequest = "Changed by the model";

		const completed = await writeAndComplete(
			workspaceRoot,
			prepared,
			candidate,
		);

		expect(completed.status).toBe("blocked");
		expect(validatorErrors(completed, "source-intent-binding")).toEqual([
			"sourceIntentInput must exactly match the prepared IntentInput",
		]);
	});

	test("blocks derived meaning until a bound user confirmation exists", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared, candidate } = await prepareCandidate(workspaceRoot);
		const entry = candidate.grounding.entries[0];
		if (!entry) throw new Error("fixture grounding is missing");
		entry.origin = "derived";
		entry.status = "pending";
		entry.question =
			"May the Agent apply this interpretation to the listed statements?";

		const completed = await writeAndComplete(
			workspaceRoot,
			prepared,
			candidate,
		);

		expect(completed.status).toBe("blocked");
		expect(
			validatorErrors(completed, "grounding-confirmation-integrity"),
		).toContain(
			"grounding.entries[0] derived grounding must be user-confirmed before Gate",
		);
		expect(
			validatorErrors(completed, "grounding-confirmation-integrity"),
		).toContain(
			"grounding.entries[0] derived grounding requires confirmationRef",
		);
	});

	test("rejects unsupported IntentInput metadata fields", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const invalidInput = {
			originalRequest: "Create a task",
			runtimeExecutionId: "must-not-be-input",
		} as unknown as IntentInputContent;

		await expect(
			prepareIntentTest({ workspaceRoot, intent: invalidInput }),
		).rejects.toThrow(
			new IntentTestError(
				"INVALID_INTENT_INPUT",
				"IntentInput contains unsupported field runtimeExecutionId",
			),
		);

		const invalidMetadata = {
			originalRequest: "Create a task",
			metadata: { model: "must-not-be-input" },
		} as unknown as IntentInputContent;
		await expect(
			prepareIntentTest({ workspaceRoot, intent: invalidMetadata }),
		).rejects.toThrow(
			new IntentTestError(
				"INVALID_INTENT_INPUT",
				"IntentInput.metadata contains unsupported field model",
			),
		);
	});

	test("rejects Stage formal outputs that diverge from Bundle cardinality", async () => {
		const workspaceRoot = await fixtureWorkspace();
		await writeFile(
			join(workspaceRoot, "catalog", "stages", "specification.yaml"),
			Bun.YAML.stringify({
				schemaVersion: "intent-loom.stage/v1alpha3",
				id: "specification",
				tools: [
					"get_stage_context",
					"read_candidate",
					"write_candidate",
					"validate_candidate",
				],
				input: [{ artifactRef: "artifact/intent-input", cardinality: "one" }],
				candidateOutput: [
					{
						artifactRef: "artifact/specification-candidate-bundle",
						cardinality: "one",
					},
				],
				formalOutput: [
					{ artifactRef: "artifact/intent", cardinality: "one" },
					{ artifactRef: "artifact/feature", cardinality: "one" },
					{
						artifactRef: "artifact/context",
						cardinality: "zero-or-more",
					},
				],
			}),
			"utf8",
		);

		await expect(
			prepareIntentTest({
				workspaceRoot,
				intent: "Create a task",
			}),
		).rejects.toThrow(
			new IntentTestError(
				"STAGE_ARTIFACT_MISMATCH",
				"Bundle members must match Stage specification formal outputs",
			),
		);
	});

	test("rejects an approval-required Gate in the candidate-only slice", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const gatePath = join(
			workspaceRoot,
			"catalog",
			"gates",
			"specification.yaml",
		);
		const gate = Bun.YAML.parse(await readFile(gatePath, "utf8")) as {
			approval: { required: boolean };
		};
		gate.approval.required = true;
		await writeFile(gatePath, Bun.YAML.stringify(gate), "utf8");

		await expect(
			prepareIntentTest({
				workspaceRoot,
				intent: "Create a task",
			}),
		).rejects.toThrow(
			new IntentTestError(
				"UNSUPPORTED_TEST_GATE",
				"Candidate-only test does not support approval-required gates",
			),
		);
	});

	test("rejects catalog resources reached through a symbolic link", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const outsideRoot = await mkdtemp(
			join(tmpdir(), "intent-loom-outside-catalog-"),
		);
		temporaryWorkspaces.push(outsideRoot);
		const artifactsPath = join(workspaceRoot, "catalog", "artifacts");
		const outsideArtifactsPath = join(outsideRoot, "artifacts");
		await rename(artifactsPath, outsideArtifactsPath);
		await symlink(
			outsideArtifactsPath,
			artifactsPath,
			process.platform === "win32" ? "junction" : "dir",
		);

		await expect(
			prepareIntentTest({
				workspaceRoot,
				intent: "Create a task",
			}),
		).rejects.toMatchObject({
			code: "PATH_OUTSIDE_WORKSPACE",
		});
	});

	test("rejects a symbolic-link execution workspace", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const outsideRoot = await mkdtemp(
			join(tmpdir(), "intent-loom-outside-execution-"),
		);
		temporaryWorkspaces.push(outsideRoot);
		await symlink(
			outsideRoot,
			join(workspaceRoot, ".loom"),
			process.platform === "win32" ? "junction" : "dir",
		);

		await expect(
			prepareIntentTest({
				workspaceRoot,
				intent: "Create a task",
			}),
		).rejects.toMatchObject({
			code: "PATH_OUTSIDE_WORKSPACE",
		});
	});

	test("rejects a Context definition changed after prepare", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared } = await prepareCandidate(workspaceRoot);
		const contextPath = join(
			workspaceRoot,
			"catalog",
			"artifacts",
			"context.yaml",
		);
		const context = await readFile(contextPath, "utf8");
		await writeFile(
			contextPath,
			`${context}\n# changed after prepare\n`,
			"utf8",
		);

		await expect(
			completeIntentTest({
				workspaceRoot,
				executionId: prepared.executionId,
			}),
		).rejects.toThrow(
			new IntentTestError(
				"STALE_RESOURCE",
				"Resource changed after prepare: catalog/artifacts/context.yaml",
			),
		);
	});

	test("rejects an Agent capability manifest changed after prepare", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const { prepared } = await prepareCandidate(workspaceRoot);
		const manifestPath = join(workspaceRoot, "tools", "manifest.yaml");
		const manifest = await readFile(manifestPath, "utf8");
		await writeFile(
			manifestPath,
			`${manifest}\n# changed after prepare\n`,
			"utf8",
		);

		await expect(
			completeIntentTest({
				workspaceRoot,
				executionId: prepared.executionId,
			}),
		).rejects.toThrow(
			new IntentTestError(
				"STALE_RESOURCE",
				"Resource changed after prepare: tools/manifest.yaml",
			),
		);
	});
});
