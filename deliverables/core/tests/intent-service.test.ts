import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AgentSubmissionError } from "../../../kernel/core/errors.ts";
import type { JsonObject } from "../../../kernel/core/types.ts";
import { createSpecificationMvpDefinitionRoot } from "../../../kernel/testing/fixture-workspace.ts";
import {
	gateRejectedDraft,
	validDraft,
} from "../../../kernel/tests/fixtures.ts";
import { IntentService } from "../runtime/intent-service.ts";

const temporaryWorkspaces: string[] = [];

afterEach(async () => {
	await Promise.all(
		temporaryWorkspaces
			.splice(0)
			.map((path) => rm(path, { recursive: true, force: true })),
	);
});

async function serviceFixture(): Promise<IntentService> {
	const [projectRoot, definitionRoot] = await Promise.all([
		mkdtemp(join(tmpdir(), "intent-loom-service-project-")),
		createSpecificationMvpDefinitionRoot(),
	]);
	temporaryWorkspaces.push(projectRoot, definitionRoot);
	return new IntentService(projectRoot, { definitionRoot });
}

describe("Intent host service", () => {
	test("publishes and accepts the named Artifact submission contract", async () => {
		const service = await serviceFixture();
		const started = await service.start("test", "用户需要预约提醒");
		const runId = started.runId as string;
		const work = started.pendingAgentWork as JsonObject;

		expect(started.status).toBe("waiting");
		expect(work.submissionContract).toMatchObject({
			schemaVersion: "intent-loom.agent-output/v1",
			artifacts: {
				specification: {
					required: true,
					instanceSchema: {
						type: "object",
						additionalProperties: false,
					},
				},
			},
		});

		await expect(
			service.submitAgent(runId, "form-draft", {
				specification: validDraft(),
			}),
		).rejects.toBeInstanceOf(AgentSubmissionError);

		const stillWaiting = await service.status(runId);
		expect(stillWaiting.status).toBe("waiting");
		expect(stillWaiting.currentStep).toBe("form-draft");
		expect(
			(
				(stillWaiting.pendingAgentWork as JsonObject)
					.submissionErrors as string[]
			)[0],
		).toContain("unsupported envelope field specification");

		await expect(
			service.submitAgent(runId, "form-draft", {
				artifacts: {
					specification: {
						schemaVersion: "intent-loom.artifact/v1alpha3",
						id: "output-specification",
						kind: "SpecificationArtifact",
						components: validDraft(),
					},
				},
			}),
		).rejects.toBeInstanceOf(AgentSubmissionError);

		const structureStillWaiting = await service.status(runId);
		expect(
			(
				(structureStillWaiting.pendingAgentWork as JsonObject)
					.submissionErrors as string[]
			)[0],
		).toContain("artifacts.specification/components is not allowed");

		const reviewing = await service.submitAgent(runId, "form-draft", {
			artifacts: { specification: validDraft() },
		});
		expect(reviewing.status).toBe("waiting");
		expect(reviewing.currentStep).toBe("semantic-review");
		expect(
			(reviewing.pendingAgentWork as JsonObject).submissionContract,
		).toEqual({
			schemaVersion: "intent-loom.agent-output/v1",
			artifacts: {},
			result: { requiresClarification: "boolean" },
		});

		const completed = await service.submitAgent(runId, "semantic-review", {
			result: { requiresClarification: false },
		});
		expect(completed.status).toBe("completed");
		expect((completed.artifacts as JsonObject).specification).toEqual(
			validDraft(),
		);
		expect(completed.pendingAgentWork).toBeUndefined();

		const status = await service.status(runId);
		expect((status.artifacts as JsonObject).specification).toEqual(
			validDraft(),
		);
	});

	test("returns Gate feedback and stops an unchanged cross-submission loop", async () => {
		const service = await serviceFixture();
		const started = await service.start("test", "用户需要重置密码");
		const runId = started.runId as string;
		const rejectedDraft = gateRejectedDraft();

		const rejectOnce = async () => {
			await service.submitAgent(runId, "form-draft", {
				artifacts: { specification: rejectedDraft },
			});
			return service.submitAgent(runId, "semantic-review", {
				result: { requiresClarification: false },
			});
		};

		const first = await rejectOnce();
		expect(first.status).toBe("waiting");
		expect(first.currentStep).toBe("form-draft");
		expect(first.gateResults).toMatchObject({
			specification: { verified: false },
		});
		expect((first.pendingAgentWork as JsonObject).gateFeedback).toMatchObject({
			specification: {
				verified: false,
				rules: [
					{
						ruleRef: "kernel.rule/required-relations",
						reasons: ["features[0] requires acceptance-criterion"],
					},
				],
			},
		});

		const second = await rejectOnce();
		expect(second.status).toBe("waiting");
		expect(second.currentStep).toBe("form-draft");

		const third = await rejectOnce();
		expect(third.status).toBe("failed");
		expect(third.failureCode).toBe("NON_CONVERGING_REVISION");
		expect(third.failureReason).toContain("rejected 3 times without a change");
		expect(third.pendingAgentWork).toBeUndefined();

		const persisted = await service.runtime.store.loadRun(runId);
		expect(persisted.revisionGuards.specification?.unchangedRejections).toBe(3);
	});
});
