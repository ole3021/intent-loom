import { afterEach, describe, expect, test } from "bun:test";
import {
	cp,
	mkdtemp,
	readFile,
	rename,
	rm,
	stat,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CandidateValidationResult } from "../kernel/contracts/types.ts";
import { IntentTestError, prepareIntentTest } from "../kernel/index.ts";
import {
	getStageContext,
	readCandidate,
	validateCandidate,
	writeCandidate,
	writeSpecificationReview,
} from "../tools/index.ts";
import {
	richIntentInput,
	validSpecificationCandidate,
	validSpecificationReviewSubmission,
} from "./specification-fixtures.ts";

const temporaryWorkspaces: string[] = [];

function requireValidationResult(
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

async function fixtureWorkspace(): Promise<string> {
	const workspaceRoot = await mkdtemp(join(tmpdir(), "intent-loom-tool-test-"));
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

async function preparedExecution(workspaceRoot: string) {
	return prepareIntentTest({
		workspaceRoot,
		intent: richIntentInput,
		workflowId: "feature-delivery",
		route: "test",
	});
}

afterEach(async () => {
	await Promise.all(
		temporaryWorkspaces
			.splice(0)
			.map((path) => rm(path, { recursive: true, force: true })),
	);
});

describe("candidate-only Tool functions", () => {
	test("returns a bounded Stage Context Pack in Artifact-first order", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await preparedExecution(workspaceRoot);
		const context = await getStageContext({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
		});

		expect(context.schemaVersion).toBe(
			"intent-loom.tool.stage-context-result/v1alpha1",
		);
		expect(context.sections.map(({ kind }) => kind)).toEqual([
			"stage-inputs",
			"applicable-contexts",
			"bound-definitions",
			"decisions-and-questions",
			"scoped-sources",
		]);
		const [inputs, contexts, definitions, collaboration, sources] =
			context.sections;
		expect(inputs.items).toEqual([
			expect.objectContaining({
				artifactRef: "artifact/intent-input",
				cardinality: "one",
				value: richIntentInput,
				provenance: expect.objectContaining({
					path: `.loom/executions/${prepared.executionId}/request.json`,
				}),
			}),
		]);
		expect(contexts).toEqual({
			kind: "applicable-contexts",
			items: [],
			availability: "not-present-in-current-stage-input",
		});
		expect(definitions.workflow.ref).toBe("feature-delivery");
		expect(definitions.stage.ref).toBe("stage/specification");
		expect(definitions.agent.ref).toBe("agent/specifier");
		expect(definitions.gate.ref).toBe("gate/specification");
		expect(definitions.artifacts.map(({ ref }) => ref)).toEqual([
			"artifact/intent-input",
			"artifact/specification-candidate-bundle",
			"artifact/intent",
			"artifact/feature",
			"artifact/context",
		]);
		expect(collaboration.availability).toBe("persisted");
		expect(collaboration.confirmedDecisions).toEqual([]);
		expect(collaboration.pendingQuestions).toEqual([]);
		expect(sources).toEqual({
			kind: "scoped-sources",
			items: [],
			availability: "not-implemented",
		});
	});

	test("reads and writes only the prepared Candidate workspace", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await preparedExecution(workspaceRoot);
		const candidateContent = Bun.YAML.stringify(
			validSpecificationCandidate(prepared.executionId),
		);

		await expect(
			readCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
			}),
		).rejects.toThrow(
			new IntentTestError(
				"CANDIDATE_NOT_FOUND",
				`Candidate has not been written for execution ${prepared.executionId}`,
			),
		);
		await expect(
			writeCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
				candidateContent: " ",
			}),
		).rejects.toThrow(
			new IntentTestError(
				"INVALID_CANDIDATE",
				"Candidate content must not be empty",
			),
		);

		const written = await writeCandidate({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
			candidateContent,
		});
		const read = await readCandidate({
			workspaceRoot,
			executionId: prepared.executionId,
			stageId: "specification",
		});

		expect(written.operation).toBe("write");
		expect(written.stageId).toBe("specification");
		expect(written.candidatePath).toBe(prepared.candidatePath);
		expect(written.candidateDigest).toBe(read.candidateDigest);
		expect(read.operation).toBe("read");
		expect(read.stageId).toBe("specification");
		expect(read.candidateContent).toBe(candidateContent);
		await expect(stat(join(workspaceRoot, "loom"))).rejects.toThrow();
	});

	test("fails closed for an invalid stage, execution ID, or stale snapshot", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await preparedExecution(workspaceRoot);

		await expect(
			readCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "solution",
			}),
		).rejects.toThrow(
			new IntentTestError(
				"EXECUTION_MISMATCH",
				"Execution stage specification does not match solution",
			),
		);
		await expect(
			readCandidate({
				workspaceRoot,
				executionId: "../escape",
				stageId: "specification",
			}),
		).rejects.toThrow(
			new IntentTestError(
				"INVALID_EXECUTION_ID",
				"Invalid execution id: ../escape",
			),
		);

		const contextPath = join(
			workspaceRoot,
			"catalog",
			"artifacts",
			"context.yaml",
		);
		const contextDefinition = await readFile(contextPath, "utf8");
		await writeFile(
			contextPath,
			`${contextDefinition}\n# stale after prepare\n`,
			"utf8",
		);
		await expect(
			writeCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
				candidateContent: "candidate: stale",
			}),
		).rejects.toThrow(
			new IntentTestError(
				"STALE_RESOURCE",
				"Resource changed after prepare: catalog/artifacts/context.yaml",
			),
		);
	});

	test("rejects controlled Candidate access through a symbolic link", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const prepared = await preparedExecution(workspaceRoot);
		const outsideRoot = await mkdtemp(
			join(tmpdir(), "intent-loom-tool-outside-"),
		);
		temporaryWorkspaces.push(outsideRoot);
		const executionDirectory = join(
			workspaceRoot,
			".loom",
			"executions",
			prepared.executionId,
		);
		const outsideExecutionDirectory = join(outsideRoot, "execution");
		await rename(executionDirectory, outsideExecutionDirectory);
		await symlink(
			outsideExecutionDirectory,
			executionDirectory,
			process.platform === "win32" ? "junction" : "dir",
		);

		await expect(
			readCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
			}),
		).rejects.toMatchObject({
			code: "PATH_OUTSIDE_WORKSPACE",
		});
		await expect(
			writeCandidate({
				workspaceRoot,
				executionId: prepared.executionId,
				stageId: "specification",
				candidateContent: "candidate: denied",
			}),
		).rejects.toMatchObject({
			code: "PATH_OUTSIDE_WORKSPACE",
		});
	});

	test("enforces Agent, Stage, and Tool constraints as an intersection", async () => {
		const stageWorkspace = await fixtureWorkspace();
		const stagePath = join(
			stageWorkspace,
			"catalog",
			"stages",
			"specification.yaml",
		);
		const stage = Bun.YAML.parse(await readFile(stagePath, "utf8")) as {
			tools: string[];
		};
		stage.tools = stage.tools.filter((name) => name !== "read_candidate");
		await writeFile(stagePath, Bun.YAML.stringify(stage), "utf8");
		const stagePrepared = await preparedExecution(stageWorkspace);
		await expect(
			readCandidate({
				workspaceRoot: stageWorkspace,
				executionId: stagePrepared.executionId,
				stageId: "specification",
			}),
		).rejects.toThrow(
			new IntentTestError(
				"TOOL_NOT_ALLOWED",
				"Stage specification does not allow Tool read_candidate",
			),
		);

		const agentWorkspace = await fixtureWorkspace();
		const agentPath = join(agentWorkspace, "agents", "specifier.md");
		const agent = await readFile(agentPath, "utf8");
		await writeFile(
			agentPath,
			agent.replace("  - write_candidate\n", ""),
			"utf8",
		);
		const agentPrepared = await preparedExecution(agentWorkspace);
		await expect(
			writeCandidate({
				workspaceRoot: agentWorkspace,
				executionId: agentPrepared.executionId,
				stageId: "specification",
				candidateContent: "candidate: denied",
			}),
		).rejects.toThrow(
			new IntentTestError(
				"TOOL_NOT_ALLOWED",
				"Agent specifier does not allow Tool write_candidate",
			),
		);

		const constraintWorkspace = await fixtureWorkspace();
		const manifestPath = join(constraintWorkspace, "tools", "manifest.yaml");
		const manifest = Bun.YAML.parse(await readFile(manifestPath, "utf8")) as {
			tools: Record<string, { currentStageSupport: string[] }>;
		};
		const readTool = manifest.tools.read_candidate;
		if (!readTool) throw new Error("read_candidate Tool fixture is missing");
		readTool.currentStageSupport = ["solution"];
		await writeFile(manifestPath, Bun.YAML.stringify(manifest), "utf8");
		await expect(preparedExecution(constraintWorkspace)).rejects.toThrow(
			new IntentTestError(
				"INVALID_DEFINITION",
				"Tool read_candidate is not executable for Stage specification",
			),
		);
	});

	test("validates only persisted Candidates through the existing Gate", async () => {
		const passingWorkspace = await fixtureWorkspace();
		const passingPrepared = await preparedExecution(passingWorkspace);
		const passingCandidate = Bun.YAML.stringify(
			validSpecificationCandidate(passingPrepared.executionId),
		);
		await expect(
			validateCandidate({
				workspaceRoot: passingWorkspace,
				executionId: passingPrepared.executionId,
				stageId: "specification",
				candidateContent: passingCandidate,
			} as Parameters<typeof validateCandidate>[0]),
		).rejects.toThrow(
			new IntentTestError(
				"INVALID_TOOL_INPUT",
				"validate_candidate does not accept candidateContent; call write_candidate first",
			),
		);
		await expect(
			stat(join(passingWorkspace, passingPrepared.candidatePath)),
		).rejects.toThrow();

		await writeCandidate({
			workspaceRoot: passingWorkspace,
			executionId: passingPrepared.executionId,
			stageId: "specification",
			candidateContent: passingCandidate,
		});
		await writeSpecificationReview({
			workspaceRoot: passingWorkspace,
			executionId: passingPrepared.executionId,
			stageId: "specification",
			review: validSpecificationReviewSubmission(
				validSpecificationCandidate(passingPrepared.executionId),
			),
		});
		const passing = await validateCandidate({
			workspaceRoot: passingWorkspace,
			executionId: passingPrepared.executionId,
			stageId: "specification",
		});

		expect(passing.status).toBe("candidate-ready");
		expect(passing.executionStatus).toBe("PENDING");
		expect(requireValidationResult(passing).gateResult.status).toBe("passed");

		const blockedWorkspace = await fixtureWorkspace();
		const blockedPrepared = await preparedExecution(blockedWorkspace);
		const invalid = validSpecificationCandidate(blockedPrepared.executionId);
		invalid.features = [];
		const writeResult = await writeCandidate({
			workspaceRoot: blockedWorkspace,
			executionId: blockedPrepared.executionId,
			stageId: "specification",
			candidateContent: Bun.YAML.stringify(invalid),
		});
		await writeSpecificationReview({
			workspaceRoot: blockedWorkspace,
			executionId: blockedPrepared.executionId,
			stageId: "specification",
			review: validSpecificationReviewSubmission(invalid),
		});
		const blocked = await validateCandidate({
			workspaceRoot: blockedWorkspace,
			executionId: blockedPrepared.executionId,
			stageId: "specification",
		});

		expect(writeResult.candidatePath).toBe(blockedPrepared.candidatePath);
		expect(blocked.status).toBe("blocked");
		expect(blocked.executionStatus).toBe("BLOCKED");
		const blockedValidation = requireValidationResult(blocked);
		expect(blockedValidation.gateResult.status).toBe("failed");
		expect(
			blockedValidation.gateResult.validatorResults.find(
				({ id }) => id === "candidate-contract",
			)?.errors,
		).toContain("featureAbsenceReason is required when features is empty");
	});
});
