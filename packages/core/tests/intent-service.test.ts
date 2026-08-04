import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	confirmationRef,
	INTERACTION_REQUEST_SCHEMA_VERSION,
	INTERACTION_RESPONSE_SCHEMA_VERSION,
} from "../../../kernel/contracts/interaction.ts";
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
		const started = await service.start("feat", "用户需要预约提醒");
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
		).toMatchObject({
			schemaVersion: "intent-loom.agent-output/v1",
			artifacts: {},
			result: { reviewDisposition: "string" },
			clarificationRequest: {
				requestSchema: {
					properties: {
						schemaVersion: {
							const: INTERACTION_REQUEST_SCHEMA_VERSION,
						},
					},
					required: ["schemaVersion", "id", "questions"],
				},
				requestExample: {
					schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
					questions: [
						{
							options: [
								{ label: "Minimal scope", value: "minimal" },
								{ label: "Complete scope", value: "complete" },
							],
						},
					],
				},
			},
		});

		const completed = await service.submitAgent(runId, "semantic-review", {
			result: { reviewDisposition: "accepted" },
		});
		expect(completed.status).toBe("completed");
		expect((completed.artifacts as JsonObject).specification).toEqual(
			validDraft(),
		);
		expect(completed.baseSnapshot).toMatchObject({
			schemaVersion: "intent-loom.base/v1",
			baseRef: "base/specification",
			version: 1,
			contentDigest: expect.stringMatching(/^[0-9a-f]{64}$/),
		});
		expect(completed.completionManifest).toMatchObject({
			schemaVersion: "intent-loom.completion-manifest/v1",
			runId,
			base: {
				ref: "base/specification",
				version: 1,
				digest: expect.stringMatching(/^[0-9a-f]{64}$/),
			},
		});
		expect(completed.pendingAgentWork).toBeUndefined();

		const status = await service.status(runId);
		expect((status.artifacts as JsonObject).specification).toEqual(
			validDraft(),
		);
	});

	test("projects confirmed answers into the next Agent Work as resolvable sources", async () => {
		const service = await serviceFixture();
		const started = await service.start("feat", "用户需要选择交付范围");
		const runId = started.runId as string;
		await service.submitAgent(runId, "form-draft", {
			artifacts: { specification: validDraft("交付范围") },
		});

		const waiting = await service.submitAgent(runId, "semantic-review", {
			clarificationRequest: {
				schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
				id: "clarify-scope",
				title: "确认交付范围",
				questions: [
					{
						id: "scope",
						prompt: "请选择交付范围",
						kind: "single-select",
						options: [
							{ label: "最小范围", value: "minimal" },
							{ label: "完整范围", value: "complete" },
						],
						required: true,
					},
				],
			},
		});
		expect(waiting.currentStep).toBe("semantic-review");
		expect(waiting.interactionResponseContract).toMatchObject({
			responseSchema: {
				properties: {
					schemaVersion: {
						const: INTERACTION_RESPONSE_SCHEMA_VERSION,
					},
				},
			},
		});

		const resumed = await service.respond(runId, {
			schemaVersion: INTERACTION_RESPONSE_SCHEMA_VERSION,
			requestId: "clarify-scope",
			answers: { scope: "minimal" },
		});
		const sourceRef = confirmationRef("clarify-scope", "scope");
		expect(
			((resumed.pendingAgentWork as JsonObject).confirmations as JsonObject)[
				sourceRef
			],
		).toMatchObject({
			ref: sourceRef,
			requestId: "clarify-scope",
			questionId: "scope",
			answer: "minimal",
		});

		const revised = validDraft("交付范围");
		const metadata = revised.metadata as JsonObject;
		(metadata.sources as JsonObject[]).push({
			id: "SRC-confirmed-scope",
			kind: "confirmation",
			locator: sourceRef,
			description: "用户确认采用最小交付范围",
		});
		(metadata.decisions as JsonObject[]).push({
			id: "DEC-001",
			statement: "本次采用最小交付范围",
			rationale: "基于澄清确认",
			status: "active",
			sourceRefs: ["SRC-confirmed-scope"],
		});
		await service.submitAgent(runId, "form-draft", {
			artifacts: { specification: revised },
		});
		const completed = await service.submitAgent(runId, "semantic-review", {
			result: { reviewDisposition: "accepted" },
		});

		expect(completed.status).toBe("completed");
		const completedSpecification = (completed.artifacts as JsonObject)
			.specification as JsonObject;
		const completedMetadata = completedSpecification.metadata as JsonObject;
		expect(((completedMetadata.decisions as JsonObject[])[0])?.sourceRefs).toEqual([
			"SRC-confirmed-scope",
		]);
	});

	test("keeps an invalid Artifact submission retryable before review", async () => {
		const service = await serviceFixture();
		const started = await service.start("feat", "用户需要重置密码");
		const runId = started.runId as string;
		const rejectedDraft = gateRejectedDraft();

		await expect(
			service.submitAgent(runId, "form-draft", {
				artifacts: { specification: rejectedDraft },
			}),
		).rejects.toBeInstanceOf(AgentSubmissionError);
		const persisted = await service.status(runId);
		expect(persisted.status).toBe("waiting");
		expect(persisted.currentStep).toBe("form-draft");
		const errors = (persisted.pendingAgentWork as JsonObject)
			.submissionErrors as string[] | undefined;
		expect(errors?.[0]).toContain(
			"/artifactId is required",
		);
	});
});
