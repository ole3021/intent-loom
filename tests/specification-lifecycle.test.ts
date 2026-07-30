import { afterEach, describe, expect, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type {
	CandidateValidationResult,
	SpecificationCandidateBundle,
} from "../kernel/contracts/types.ts";
import {
	IntentTestError,
	prepareIntentFeature,
	prepareIntentTest,
} from "../kernel/index.ts";
import { parseYaml } from "../kernel/serialization/yaml.ts";
import {
	formalizeCandidate,
	getStageContext,
	recordClarification,
	validateCandidate,
	writeCandidate,
	writeSpecificationReview,
} from "../tools/index.ts";
import {
	richIntentInput,
	synchronizeReviewPassEvidence,
	validSpecificationCandidate,
	validSpecificationReviewSubmission,
} from "./specification-fixtures.ts";

const temporaryWorkspaces: string[] = [];
const featureHandlerPath = join(
	process.cwd(),
	"interfaces",
	"operations",
	"intent-feature",
	"handler.ts",
);

async function fixtureWorkspace(): Promise<string> {
	const workspaceRoot = await mkdtemp(join(tmpdir(), "intent-loom-lifecycle-"));
	temporaryWorkspaces.push(workspaceRoot);
	for (const directory of ["catalog", "agents", "skills", "tools"]) {
		await cp(join(process.cwd(), directory), join(workspaceRoot, directory), {
			recursive: true,
		});
	}
	return workspaceRoot;
}

async function persistCandidate(
	workspaceRoot: string,
	executionId: string,
	candidate: SpecificationCandidateBundle,
): Promise<void> {
	await writeCandidate({
		workspaceRoot,
		executionId,
		stageId: "specification",
		candidateContent: Bun.YAML.stringify(candidate),
	});
	await writeSpecificationReview({
		workspaceRoot,
		executionId,
		stageId: "specification",
		review: validSpecificationReviewSubmission(candidate),
	});
}

function requireGate(
	result: Awaited<ReturnType<typeof validateCandidate>>,
): CandidateValidationResult {
	if (
		result.status === "clarification-required" ||
		result.status === "semantic-review-failed"
	) {
		throw new Error("Expected deterministic Gate validation");
	}
	return result;
}

async function runFeatureCommand(
	workspaceRoot: string,
	args: string[],
	standardInput?: string,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
	const subprocess = Bun.spawn({
		cmd: [process.execPath, "run", featureHandlerPath, ...args],
		cwd: workspaceRoot,
		stdin: standardInput === undefined ? "ignore" : new Blob([standardInput]),
		stdout: "pipe",
		stderr: "pipe",
	});
	const [exitCode, stdout, stderr] = await Promise.all([
		subprocess.exited,
		new Response(subprocess.stdout).text(),
		new Response(subprocess.stderr).text(),
	]);
	return { exitCode, stdout, stderr };
}

afterEach(async () => {
	await Promise.all(
		temporaryWorkspaces
			.splice(0)
			.map((path) => rm(path, { recursive: true, force: true })),
	);
});

describe("Specification semantic review and formalization lifecycle", () => {
	test("blocks a Feature Requirement that no Acceptance Criterion verifies", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await prepareIntentTest({
			workspaceRoot,
			intent: richIntentInput,
		});
		const candidate = validSpecificationCandidate(
			prepared.executionId,
			richIntentInput,
		);
		const criterion = candidate.features[0]?.acceptanceCriteria[0];
		if (!criterion) throw new Error("Fixture criterion is missing");
		criterion.verifiesRequirements = [];
		await persistCandidate(workspaceRoot, prepared.executionId, candidate);

		const result = requireGate(
			await validateCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
			}),
		);
		const errors =
			result.gateResult.validatorResults.find(
				({ id }) => id === "reference-integrity",
			)?.errors ?? [];

		expect(result.status).toBe("blocked");
		expect(errors).toContain(
			"features[0].acceptanceCriteria[0].verifiesRequirements must be a non-empty string array",
		);
		expect(errors).toContain(
			"features[0].requirements FEA-001-REQ-01 has no Acceptance Criterion",
		);
	});

	test("requires clarification for vague criteria before running the Gate", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await prepareIntentTest({
			workspaceRoot,
			intent: richIntentInput,
		});
		const candidate = validSpecificationCandidate(
			prepared.executionId,
			richIntentInput,
		);
		const criterion = candidate.features[0]?.acceptanceCriteria[0];
		if (!criterion) throw new Error("Fixture criterion is missing");
		criterion.statement = "满足用户确认的要求";
		await persistCandidate(workspaceRoot, prepared.executionId, candidate);
		const review = validSpecificationReviewSubmission(candidate);
		const check = review.criterionChecks.find(
			({ criterionRef }) => criterionRef === criterion.id,
		);
		if (!check) throw new Error("Fixture review check is missing");
		check.verdict = "unverifiable";
		check.rationale =
			"The criterion is circular and has no observable outcome.";
		review.status = "clarification-required";
		review.questions = [
			{
				id: "Q-VAGUE-001",
				issueId: "ISSUE-VAGUE-001",
				question: `验收标准 ${criterion.id} 的可观察完成条件是什么？`,
				affectedRefs: [criterion.id],
			},
		];
		synchronizeReviewPassEvidence(review);
		await writeSpecificationReview({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
			review,
		});

		const result = await validateCandidate({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
		});

		expect(result.status).toBe("clarification-required");
		expect(result.semanticReviewResult.status).toBe("clarification-required");
		expect(result.semanticReviewResult.issues).toEqual([
			expect.objectContaining({
				code: "CRITERION_MISALIGNMENT",
				affectedRefs: expect.arrayContaining([criterion.id]),
			}),
			expect.objectContaining({
				code: "BLOCKING_QUESTION",
				affectedRefs: [criterion.id],
			}),
		]);
		await expect(
			stat(
				join(
					workspaceRoot,
					".loom",
					"executions",
					prepared.executionId,
					"gate-result.json",
				),
			),
		).rejects.toThrow();
	});

	test("reports malformed semantic review separately from Gate failure", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await prepareIntentTest({
			workspaceRoot,
			intent: richIntentInput,
		});
		const candidate = validSpecificationCandidate(
			prepared.executionId,
			richIntentInput,
		);
		const firstRule = candidate.features[0]?.rules[0];
		if (!firstRule) throw new Error("Fixture Rule is missing");
		firstRule.confirmationRef = "CONF-does-not-exist";
		const grounding = candidate.grounding.entries[0];
		if (!grounding) throw new Error("Fixture grounding is missing");
		grounding.origin = "derived";
		grounding.confirmationRef = "CONF-does-not-exist";
		await persistCandidate(workspaceRoot, prepared.executionId, candidate);

		const result = await validateCandidate({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
		});

		expect(result.status).toBe("semantic-review-failed");
		expect(result.executionStatus).toBe("BLOCKED");
		expect(result.semanticReviewResult.status).toBe("failed");
		expect(result.semanticReviewResult.issues).toEqual([
			expect.objectContaining({
				code: "UNKNOWN_CONFIRMATION",
				affectedRefs: ["CONF-does-not-exist"],
			}),
		]);
		expect(result).not.toHaveProperty("gateResult");
	});

	test("rejects a stale review after the Candidate changes", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await prepareIntentTest({
			workspaceRoot,
			intent: richIntentInput,
		});
		const candidate = validSpecificationCandidate(
			prepared.executionId,
			richIntentInput,
		);
		await persistCandidate(workspaceRoot, prepared.executionId, candidate);
		candidate.intent.objective = "Changed after independent review";
		await writeCandidate({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
			candidateContent: Bun.YAML.stringify(candidate),
		});

		const result = await validateCandidate({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
		});

		expect(result.status).toBe("semantic-review-failed");
		expect(result.semanticReviewResult.issues).toEqual([
			expect.objectContaining({
				code: "INVALID_SEMANTIC_REVIEW",
				affectedRefs: ["specification-review"],
			}),
		]);
		expect(result).not.toHaveProperty("gateResult");
	});

	test("requires two independent review contexts for high assurance", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await prepareIntentTest({
			workspaceRoot,
			intent: richIntentInput,
		});
		const candidate = validSpecificationCandidate(
			prepared.executionId,
			richIntentInput,
		);
		candidate.reviewProfile = "high-assurance";
		await writeCandidate({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
			candidateContent: Bun.YAML.stringify(candidate),
		});
		const incompleteReview = validSpecificationReviewSubmission(candidate);
		incompleteReview.profile = "high-assurance";
		await writeSpecificationReview({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
			review: incompleteReview,
		});

		const insufficient = await validateCandidate({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
		});
		expect(insufficient.status).toBe("semantic-review-failed");
		expect(insufficient.semanticReviewResult.issues).toEqual([
			expect.objectContaining({
				code: "INVALID_SEMANTIC_REVIEW",
				affectedRefs: ["specification-review.reviewPasses"],
			}),
		]);

		const review = synchronizeReviewPassEvidence(
			validSpecificationReviewSubmission(candidate),
			"high-assurance",
		);
		await writeSpecificationReview({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
			review,
		});
		const sufficient = requireGate(
			await validateCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
			}),
		);
		expect(sufficient.status).toBe("candidate-ready");
		expect(sufficient.gateResult.status).toBe("passed");
	});

	test("persists a near-duplicate confirmation and resumes validation", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await prepareIntentTest({
			workspaceRoot,
			intent: richIntentInput,
		});
		const candidate = validSpecificationCandidate(
			prepared.executionId,
			richIntentInput,
		);
		const firstRule = candidate.features[0]?.rules[0];
		const secondRule = candidate.features[1]?.rules[0];
		if (!firstRule || !secondRule) throw new Error("Fixture Rules are missing");
		firstRule.statement = "用户必须可以创建并保存任务";
		secondRule.statement = "用户应当可以创建并保存任务";
		await writeCandidate({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
			candidateContent: Bun.YAML.stringify(candidate),
		});
		const review = validSpecificationReviewSubmission(candidate);
		review.status = "clarification-required";
		review.semanticIssues = [
			{
				id: "ISSUE-DUPLICATE-001",
				code: "NEAR_DUPLICATE_RULE",
				message: "Two Rules have near-duplicate meaning.",
				affectedRefs: [firstRule.id, secondRule.id],
				question: "两条规则应合并，还是明确保留为不同规则？",
			},
		];
		review.questions = [
			{
				id: "Q-DUPLICATE-001",
				issueId: "ISSUE-DUPLICATE-001",
				question: "两条规则应合并，还是明确保留为不同规则？",
				affectedRefs: [firstRule.id, secondRule.id],
			},
		];
		synchronizeReviewPassEvidence(review);
		await writeSpecificationReview({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
			review,
		});

		const waiting = await validateCandidate({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
		});
		expect(waiting.status).toBe("clarification-required");
		expect(waiting.semanticReviewResult.issues[0]).toEqual(
			expect.objectContaining({
				code: "NEAR_DUPLICATE_RULE",
				affectedRefs: [firstRule.id, secondRule.id],
			}),
		);

		const before = await getStageContext({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
		});
		const question = before.sections[3].pendingQuestions[0];
		const duplicateQuestion = before.sections[3].pendingQuestions[1];
		if (!question || !duplicateQuestion) {
			throw new Error("Expected persisted duplicate-review questions");
		}
		const recorded = await recordClarification({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
			responses: [
				{
					questionId: question.id,
					summary: "两条相似规则分别约束创建与查看能力，保留为不同规则。",
					answer: "两条规则面向不同能力，明确保留为不同规则。",
					resolution: "confirmed-separate",
				},
				{
					questionId: duplicateQuestion.id,
					summary: "同一审查问题的冗余确认，不影响最终 Specification。",
					answer: "这是重复记录，最终规格不需要引用。",
					resolution: "clarified",
				},
			],
		});
		const decision = recorded.state.confirmedDecisions[0];
		if (!decision) throw new Error("Expected a persisted confirmation");
		firstRule.confirmationRef = decision.id;
		secondRule.confirmationRef = decision.id;
		const explicitEntry = candidate.grounding.entries[0];
		if (!explicitEntry) throw new Error("Fixture grounding is missing");
		explicitEntry.affectedRefs = explicitEntry.affectedRefs.filter(
			(ref) => ref !== firstRule.id && ref !== secondRule.id,
		);
		candidate.grounding.entries.push({
			id: "GRD-002",
			affectedRefs: [firstRule.id, secondRule.id],
			origin: "derived",
			status: "confirmed",
			sourceRefs: ["EVD-001"],
			rationale:
				"The user authorized keeping these similar statements as distinct capability-specific Rules.",
			confirmationRef: decision.id,
		});
		await persistCandidate(workspaceRoot, prepared.executionId, candidate);

		const resumed = requireGate(
			await validateCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
			}),
		);
		const after = await getStageContext({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
		});

		expect(resumed.status).toBe("candidate-ready");
		expect(resumed.semanticReviewResult.status).toBe("clear");
		expect(resumed.gateResult.status).toBe("passed");
		expect(after.sections[3].pendingQuestions).toEqual([]);
		expect(after.sections[3].confirmedDecisions).toEqual([
			expect.objectContaining({
				id: decision.id,
				resolution: "confirmed-separate",
				issueId: question.issueId,
				summary: "两条相似规则分别约束创建与查看能力，保留为不同规则。",
				question: question.question,
				rawAnswer: "两条规则面向不同能力，明确保留为不同规则。",
				affectedRefs: [firstRule.id, secondRule.id],
			}),
		]);
	});

	test("formalizes only a current, clear, Gate-passing feature Candidate", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await prepareIntentFeature({
			workspaceRoot,
			intent: richIntentInput,
		});
		const candidate = validSpecificationCandidate(
			prepared.executionId,
			richIntentInput,
		);
		await persistCandidate(workspaceRoot, prepared.executionId, candidate);
		const validation = requireGate(
			await validateCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
			}),
		);
		expect(validation.status).toBe("candidate-ready");

		const formalized = await formalizeCandidate({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
		});
		const manifestBeforeConflict = await readFile(
			join(workspaceRoot, formalized.manifestPath),
			"utf8",
		);
		const intentArtifactContent = await readFile(
			join(workspaceRoot, formalized.artifacts[0]?.path ?? ""),
			"utf8",
		);
		const intentArtifact = parseYaml(intentArtifactContent);
		const formalManifest = parseYaml(manifestBeforeConflict) as {
			specificationId: string;
			title: string;
			currentRevision: string;
			sourceExecution: { executionId: string };
			governance: unknown;
			revisions: Array<{ id: string; title: string; artifacts: unknown[] }>;
		};

		expect(manifestBeforeConflict.startsWith("schemaVersion:")).toBeTrue();
		expect(manifestBeforeConflict).toContain("\nrevisions:\n");
		expect(manifestBeforeConflict).not.toContain("&sourceExecution");
		expect(intentArtifactContent.startsWith("schemaVersion:")).toBeTrue();
		expect(intentArtifactContent).toContain("\nassumptions: []\n");
		expect(formalized.specificationId).toBe("spec-task-management");
		expect(formalized.title).toBe("Task management");
		expect(formalized.revisionId).toBe("r1");
		expect(formalized.revisions).toHaveLength(1);
		expect(formalized.artifacts).toHaveLength(
			1 + candidate.features.length + candidate.contexts.length,
		);
		expect(formalized.manifestPath).toBe(
			"intent/specifications/spec-task-management/manifest.yaml",
		);
		expect(
			(
				await stat(
					join(
						workspaceRoot,
						"intent",
						"specifications",
						"spec-task-management",
					),
				)
			).isDirectory(),
		).toBeTrue();
		await expect(stat(join(workspaceRoot, "loom"))).rejects.toThrow();
		expect(formalized.semanticReviewResultPath).toBe(
			`.loom/executions/${prepared.executionId}/semantic-review-result.json`,
		);
		expect(formalized.gateResultPath).toBe(
			`.loom/executions/${prepared.executionId}/gate-result.json`,
		);
		expect(intentArtifact).toEqual(
			expect.objectContaining({
				schemaVersion: "intent-loom.formal-artifact/v1alpha1",
				kind: "IntentArtifact",
				id: "INT-001",
				source: expect.objectContaining({
					executionId: prepared.executionId,
					candidateDigest: formalized.candidateDigest,
				}),
			}),
		);
		expect(formalManifest.governance).toEqual({
			specificationReview: {
				path: formalized.specificationReviewPath,
				status: "clear",
				candidateDigest: formalized.candidateDigest,
			},
			semanticReviewResult: {
				path: formalized.semanticReviewResultPath,
				status: "clear",
				candidateDigest: formalized.candidateDigest,
			},
			gateResult: {
				path: formalized.gateResultPath,
				status: "passed",
				candidateDigest: formalized.candidateDigest,
			},
			confirmations: [],
		});
		expect(formalManifest).toMatchObject({
			specificationId: "spec-task-management",
			title: "Task management",
			currentRevision: "r1",
			sourceExecution: { executionId: prepared.executionId },
			revisions: [
				{
					id: "r1",
					title: "Task management",
					artifacts: expect.any(Array),
				},
			],
		});
		await expect(
			formalizeCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
			}),
		).rejects.toThrow(
			new IntentTestError(
				"SPECIFICATION_ID_CONFLICT",
				"Specification spec-task-management already exists; choose a different ID for a new feature or wait for the future intent change operation",
			),
		);
		expect(
			await readFile(join(workspaceRoot, formalized.manifestPath), "utf8"),
		).toBe(manifestBeforeConflict);
		expect(formalized.remainingStages).toEqual([
			"solution",
			"delivery",
			"verification",
		]);
		expect(
			await readFile(
				join(
					workspaceRoot,
					".loom",
					"executions",
					prepared.executionId,
					"formalization-result.json",
				),
				"utf8",
			),
		).toContain(formalized.manifestPath);
	});

	test("blocks an invalid proposed Specification ID before feature formalization", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await prepareIntentFeature({
			workspaceRoot,
			intent: richIntentInput,
		});
		const candidate = validSpecificationCandidate(
			prepared.executionId,
			richIntentInput,
		);
		if (!candidate.formalization)
			throw new Error("Fixture metadata is missing");
		candidate.formalization.specificationId = "spec-Invalid_Path";
		await persistCandidate(workspaceRoot, prepared.executionId, candidate);

		const result = requireGate(
			await validateCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
			}),
		);
		expect(result.status).toBe("blocked");
		expect(
			result.gateResult.validatorResults.find(
				({ id }) => id === "candidate-contract",
			)?.errors,
		).toContain(
			"formalization.specificationId must use lowercase spec-<slug> form",
		);
		await expect(stat(join(workspaceRoot, "intent"))).rejects.toThrow();
	});

	test("simulates an IDE Agent through the intent.feature command bridge", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const preparedCommand = await runFeatureCommand(workspaceRoot, [
			"prepare",
			"--goal",
			richIntentInput.originalRequest,
		]);
		expect(preparedCommand.exitCode).toBe(0);
		expect(preparedCommand.stderr).toBe("");
		const prepared = JSON.parse(preparedCommand.stdout) as {
			executionId: string;
			completeCommand: string;
		};
		const candidate = validSpecificationCandidate(prepared.executionId, {
			originalRequest: richIntentInput.originalRequest,
		});
		const written = await runFeatureCommand(
			workspaceRoot,
			["write-candidate", "--execution", prepared.executionId],
			Bun.YAML.stringify(candidate),
		);
		expect(written.exitCode).toBe(0);
		const reviewed = await runFeatureCommand(
			workspaceRoot,
			["write-review", "--execution", prepared.executionId],
			JSON.stringify({
				review: validSpecificationReviewSubmission(candidate),
			}),
		);
		expect(reviewed.exitCode).toBe(0);

		const completed = await runFeatureCommand(workspaceRoot, [
			"complete",
			"--execution",
			prepared.executionId,
		]);
		const result = JSON.parse(completed.stdout) as {
			status: string;
			semanticReviewResult: { status: string };
			gateResult: { status: string };
			formalization: { manifestPath: string };
		};

		expect(completed.exitCode).toBe(0);
		expect(completed.stderr).toBe("");
		expect(prepared.completeCommand).toContain("intent:feature complete");
		expect(result.status).toBe("specification-formalized");
		expect(result.semanticReviewResult.status).toBe("clear");
		expect(result.gateResult.status).toBe("passed");
		expect(
			await readFile(
				join(workspaceRoot, result.formalization.manifestPath),
				"utf8",
			),
		).toContain("remainingStages:");
	});

	test("rejects formalization from an intent.test execution", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await prepareIntentTest({
			workspaceRoot,
			intent: richIntentInput,
		});
		const candidate = validSpecificationCandidate(
			prepared.executionId,
			richIntentInput,
		);
		await persistCandidate(workspaceRoot, prepared.executionId, candidate);
		requireGate(
			await validateCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
			}),
		);

		await expect(
			formalizeCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
			}),
		).rejects.toThrow(
			new IntentTestError(
				"FORMALIZATION_NOT_ALLOWED",
				"Only intent.feature executions may create formal intent/ Artifacts",
			),
		);
	});
});
