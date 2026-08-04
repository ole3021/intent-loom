import { afterEach, describe, expect, test } from "bun:test";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
	BaseMergeContract,
	BaseSnapshot,
	JsonObject,
	StageDefinition,
} from "../core/types.ts";
import {
	AgentSubmissionError,
	AgentWorkRequiredError,
	CONFLICT_REPORT_SCHEMA_VERSION,
	confirmationRef,
	createDefaultBaseMergeContractRegistry,
	createDefaultRuleRegistry,
	emptyBaseSnapshot,
	INTERACTION_REQUEST_SCHEMA_VERSION,
	INTERACTION_RESPONSE_SCHEMA_VERSION,
	InteractionSubmissionError,
	Kernel,
	KernelError,
	Resolver,
	validateStageGraph,
} from "../index.ts";
import type { KernelAdapters } from "../ports/adapters.ts";
import { createSpecificationMvpDefinitionRoot } from "../testing/fixture-workspace.ts";
import {
	ScriptedAgentAdapter,
	ScriptedInteractionAdapter,
} from "../testing/scripted-adapters.ts";
import { gateRejectedDraft, sampleIntent, validDraft } from "./fixtures.ts";

const temporaryWorkspaces: string[] = [];
const specificationOutput = (artifact: JsonObject) => ({
	artifacts: { specification: artifact },
});

function adapters(
	agentScripts: ConstructorParameters<typeof ScriptedAgentAdapter>[0],
	interactionScripts: ConstructorParameters<
		typeof ScriptedInteractionAdapter
	>[0] = {},
): KernelAdapters {
	return {
		agent: new ScriptedAgentAdapter(agentScripts),
		interaction: new ScriptedInteractionAdapter(interactionScripts),
	};
}

async function fixtureWorkspace(): Promise<string> {
	const root = await createSpecificationMvpDefinitionRoot();
	temporaryWorkspaces.push(root);
	return root;
}

afterEach(async () => {
	await Promise.all(
		temporaryWorkspaces
			.splice(0)
			.map((path) => rm(path, { recursive: true, force: true })),
	);
});

describe("Specification Kernel MVP", () => {
	test("persists a host Agent Work Request before an Agent Step executes", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const outcome = await kernel.start(
			"workflow/specification-mvp",
			sampleIntent,
			{
				agent: {
					execute: () => {
						throw new AgentWorkRequiredError();
					},
				},
				interaction: {
					execute: () => {
						throw new Error("Interaction must not run before Agent Work");
					},
					},
					},
				);

		expect(outcome.run.status).toBe("waiting");
		expect(outcome.run.currentStep).toBe("form-draft");
		expect(outcome.run.pendingAgentWork).toMatchObject({
			schemaVersion: "intent-loom.agent-work/v2",
			stepId: "form-draft",
			agentRef: "agent/artifact-author",
			input: sampleIntent,
			ownedBase: {
				baseRef: "base/specification",
				ownerStageRef: "stage/specification",
				version: 0,
				document: {},
				contentDigest: expect.any(String),
			},
			referenceBases: {},
			artifactSchemas: {
				specification: {
					kind: "SpecificationArtifact",
					instanceSchema: {
						type: "object",
						additionalProperties: false,
					},
				},
			},
			gates: {
				"gate/specification": {
					id: "specification",
					appliesTo: { output: "specification" },
				},
			},
			submissionContract: {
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
			},
		});
		expect(outcome.run.pendingAgentWork?.skills).toHaveProperty(
			"input-grounding",
		);
	});

	test("resolves and fixes the complete single-Stage resource graph", async () => {
		const root = await fixtureWorkspace();
		const definition = await new Resolver(
			root,
			createDefaultRuleRegistry(),
		).resolve("workflow/specification-mvp");

		expect(definition.workflow.definition.stages).toEqual([
			"stage/specification",
		]);
		expect(definition.stage.definition.startStep).toBe("form-draft");
		expect(Object.keys(definition.artifacts).sort()).toEqual([
			"artifact/input-intent",
			"artifact/output-specification",
		]);
		expect(definition.gates["gate/specification"]?.ref).toBe(
			"gate/specification",
		);
		expect(Object.keys(definition.agents).sort()).toEqual(
			[
				...new Set(
					definition.stage.definition.steps
						.filter((step) => step.type === "agent")
						.map((step) => step.agentRef),
				),
			].sort(),
		);
		expect(definition.rules.map(({ ref }) => ref)).toEqual([
			"kernel.rule/schema-conformance",
		]);
	});

	test("clarifies, revises, re-reviews, and completes with an Artifact", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const revised = validDraft(
			"团队任务看板",
			"项目成员能看到分配给自己的任务",
		);
		const metadata = revised.metadata as JsonObject;
		(metadata.decisions as JsonObject[]).push({
			id: "DEC-001",
			statement: "通知仅发送给任务负责人",
			rationale: "用户确认通知范围",
			status: "active",
			sourceRefs: [confirmationRef("notification-scope", "scope")],
		});

		const outcome = await kernel.start(
			"workflow/specification-mvp",
			sampleIntent,
			adapters(
				{
					"form-draft": [
						specificationOutput(validDraft("团队任务看板")),
						specificationOutput(revised),
					],
					"semantic-review": [
						{
							clarificationRequest: {
								schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
								id: "notification-scope",
								title: "确认通知范围",
								questions: [
									{
										id: "scope",
										prompt: "新任务应通知哪些人？",
										kind: "single-select",
										options: [
											{ label: "仅负责人", value: "assignee" },
											{ label: "全体成员", value: "team" },
										],
										required: true,
									},
								],
							},
						},
						{ result: { reviewDisposition: "accepted" } },
					],
				},
				{
					clarification: [
						{
							response: {
								schemaVersion: INTERACTION_RESPONSE_SCHEMA_VERSION,
								requestId: "notification-scope",
								answers: { scope: "assignee" },
							},
					},
					],
				},
			),
		);

		expect({
			status: outcome.run.status,
			failureCode: outcome.run.failureCode,
			failureReason: outcome.run.failureReason,
		}).toEqual({
			status: "completed",
			failureCode: undefined,
			failureReason: undefined,
		});
		expect(outcome.run.gateResults.specification).toEqual({
			verified: true,
			rules: [],
		});
		expect(outcome.run.confirmations).toHaveProperty(
			"confirmation/notification-scope/scope",
		);
		expect(outcome.artifacts?.specification).toEqual(revised);
		expect(outcome.run.artifactPaths?.specification).toContain(
			".loom/kernel-artifacts/",
		);
		expect(
			outcome.run.stepResults.filter(({ stepId }) => stepId === "form-draft"),
		).toHaveLength(2);
		expect(
			outcome.run.stepResults.find(
				({ stepId, output }) =>
					stepId === "semantic-review" && "clarification" in (output ?? {}),
			)?.output,
		).toEqual({
			clarification: {
				schemaVersion: INTERACTION_RESPONSE_SCHEMA_VERSION,
				requestId: "notification-scope",
				answers: { scope: "assignee" },
			},
		});
	});

	test("routes needsRevision to the current Stage Author", async () => {
		const root = await fixtureWorkspace();
		const revised = validDraft("修订后的规格");
		const outcome = await new Kernel(root).start(
			"workflow/specification-mvp",
			sampleIntent,
			adapters({
				"form-draft": [
					specificationOutput(validDraft("初始规格")),
					specificationOutput(revised),
				],
				"semantic-review": [
					{ result: { reviewDisposition: "needsRevision" } },
					{ result: { reviewDisposition: "accepted" } },
				],
			}),
		);

		expect(outcome.run.status).toBe("completed");
		expect(outcome.artifacts?.specification).toEqual(revised);
		expect(
			outcome.run.stepResults.filter(({ stepId }) => stepId === "form-draft"),
		).toHaveLength(2);
	});

	test("rejects a mixed clarification and Review disposition submission", async () => {
		const root = await fixtureWorkspace();
		await expect(
			new Kernel(root).start(
				"workflow/specification-mvp",
				sampleIntent,
				adapters({
					"form-draft": [specificationOutput(validDraft())],
					"semantic-review": [
						{
							result: { reviewDisposition: "accepted" },
							clarificationRequest: {
								schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
								id: "mixed-review",
								questions: [
									{
										id: "scope",
										prompt: "请选择范围",
										kind: "text",
									},
								],
							},
						},
					],
				}),
			),
		).rejects.toThrow(
			"cannot return reviewDisposition with clarificationRequest",
		);
	});

	test("rejects the legacy Review outcome field with an actionable error", async () => {
		const root = await fixtureWorkspace();
		await expect(
			new Kernel(root).start(
				"workflow/specification-mvp",
				sampleIntent,
				adapters({
					"form-draft": [specificationOutput(validDraft())],
					"semantic-review": [{ result: { outcome: "approve" } }],
				}),
			),
		).rejects.toThrow(
			"uses legacy Result field outcome; use reviewDisposition",
		);
	});

	test("routes a normal verified:false Gate result back to Draft without an Artifact", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		await expect(
			kernel.start(
			"workflow/specification-mvp",
			sampleIntent,
			adapters({
				"form-draft": [specificationOutput(gateRejectedDraft())],
				"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
			}),
				{ maxSteps: 3 },
			),
		).rejects.toBeInstanceOf(AgentSubmissionError);
		expect(await kernel.store.loadBase("base/specification")).toBeUndefined();
	});

	test("completes a directly clear and verified Draft", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const draft = validDraft("预约提醒", "用户会在预约前收到提醒");
		const outcome = await kernel.start(
			"workflow/specification-mvp",
			sampleIntent,
			adapters({
				"form-draft": [specificationOutput(draft)],
				"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
			}),
		);

		expect(outcome.run.status).toBe("completed");
		expect(outcome.run.currentStep).toBe("complete");
		expect(outcome.run.gateResults.specification?.verified).toBe(true);
		expect(outcome.artifacts?.specification).toEqual(draft);

		const persistedRun = JSON.parse(
			await readFile(
				join(root, ".loom/kernel-runs", outcome.run.id, "run.json"),
				"utf8",
			),
		);
		const persistedDefinition = JSON.parse(
			await readFile(
				join(root, ".loom/kernel-runs", outcome.run.id, "definition.json"),
				"utf8",
			),
		);
		expect(persistedRun.gateResults.specification.verified).toBe(true);
		expect(persistedDefinition.id).toBe(outcome.run.definitionId);
	});

	test("persists and returns multiple named Artifact outputs", async () => {
		const root = await fixtureWorkspace();
		const stagePath = join(
			root,
			"workflows/stages/specification/specification.yaml",
		);
		const stage = await readFile(stagePath, "utf8");
		await writeFile(
			stagePath,
			stage
				.replace(
					"  specification:\n    artifactRef: artifact/output-specification",
					"  specification:\n    artifactRef: artifact/output-specification\n  companion:\n    artifactRef: artifact/output-specification",
				)
				.replace(
					"    artifactOutputs:\n      - specification",
					"    artifactOutputs:\n      - specification\n      - companion",
				)
				.replace(
					"    next: complete",
					"    next: companion-gate\n\n  - id: companion-gate\n    type: gate\n    gateRef: gate/companion\n    result:\n      verified: boolean\n    next: complete",
				),
		);
		const sourceGate = await readFile(
			join(root, "workflows/stages/specification/gates/specification.yaml"),
			"utf8",
		);
		await writeFile(
			join(root, "workflows/stages/specification/gates/companion.yaml"),
			sourceGate
				.replace("id: specification", "id: companion")
				.replace("output: specification", "output: companion"),
		);

		const specification = validDraft("主要规格");
		const companion = validDraft("配套规格");
		const outcome = await new Kernel(root).start(
			"workflow/specification-mvp",
			sampleIntent,
			adapters({
				"form-draft": [
					{
						artifacts: { specification, companion },
					},
				],
				"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
			}),
		);

		expect(outcome.run.status).toBe("completed");
		expect(outcome.artifacts).toEqual({ specification, companion });
		expect(Object.keys(outcome.run.artifactPaths ?? {}).sort()).toEqual([
			"companion",
			"specification",
		]);
		expect(outcome.run.gateResults.specification?.verified).toBe(true);
		expect(outcome.run.gateResults.companion?.verified).toBe(true);
	});

	test("makes an Agent execution failure terminal", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const runtimeFailure = await kernel.start(
			"workflow/specification-mvp",
			sampleIntent,
			adapters({
				"form-draft": [new Error("controlled Agent crashed")],
			}),
		);
		expect(runtimeFailure.run.status).toBe("failed");
		expect(runtimeFailure.run.failureCode).toBe("STEP_EXECUTION_FAILED");
		expect(runtimeFailure.run.failureReason).toBe("controlled Agent crashed");
		expect(runtimeFailure.artifacts).toBeUndefined();
		expect(runtimeFailure.run.pendingAgentWork).toBeUndefined();
	});

	test("makes an Interaction execution failure terminal", async () => {
		const root = await fixtureWorkspace();
		const runtimeFailure = await new Kernel(root).start(
			"workflow/specification-mvp",
			sampleIntent,
			adapters(
				{
					"form-draft": [specificationOutput(validDraft())],
					"semantic-review": [
						{
							clarificationRequest: {
								schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
								id: "execution-failure",
								questions: [
									{
										id: "scope",
										prompt: "请选择范围",
										kind: "text",
									},
								],
							},
						},
					],
				},
				{ clarification: [new Error("interaction infrastructure failed")] },
			),
		);

		expect(runtimeFailure.run.status).toBe("failed");
		expect(runtimeFailure.run.failureCode).toBe("STEP_EXECUTION_FAILED");
		expect(runtimeFailure.run.failureReason).toBe(
			"interaction infrastructure failed",
		);
		expect(runtimeFailure.run.pendingInteraction).toBeUndefined();
	});

	test("keeps invalid host Agent submissions retryable", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const waiting = await kernel.start(
			"workflow/specification-mvp",
			sampleIntent,
			{
				agent: {
					execute: () => {
						throw new AgentWorkRequiredError();
					},
				},
				interaction: {
					execute: () => {
						throw new Error("Interaction must not run");
					},
				},
			},
		);

		await expect(
			kernel.run(waiting.run.id, {
				agent: {
					execute: () => ({ specification: validDraft() }) as never,
				},
				interaction: {
					execute: () => {
						throw new Error("Interaction must not run");
					},
				},
			}),
		).rejects.toBeInstanceOf(AgentSubmissionError);

		const persisted = await kernel.store.loadRun(waiting.run.id);
		expect(persisted.status).toBe("waiting");
		expect(persisted.currentStep).toBe("form-draft");
		expect(persisted.stepResults).toHaveLength(0);
		expect(persisted.pendingAgentWork?.stepId).toBe("form-draft");
		expect(persisted.pendingAgentWork?.submissionErrors?.[0]).toContain(
			"unsupported envelope field specification",
		);
		expect(persisted.submissionRejections).toHaveLength(1);
		expect(persisted.submissionRejections[0]).toMatchObject({
			sequence: 1,
			stepId: "form-draft",
			submissionType: "agent",
			error: {
				code: "INVALID_AGENT_SUBMISSION",
				message:
					"Agent Step form-draft contains unsupported envelope field specification",
			},
		});

		await expect(
			kernel.run(waiting.run.id, {
				agent: {
					execute: () => ({
						artifacts: {
							specification: {
								schemaVersion: "intent-loom.artifact/v1alpha3",
								id: "output-specification",
								kind: "SpecificationArtifact",
								components: validDraft(),
							},
						},
					}),
				},
				interaction: {
					execute: () => {
						throw new Error("Interaction must not run");
					},
				},
			}),
		).rejects.toBeInstanceOf(AgentSubmissionError);

		const structurallyRejected = await kernel.store.loadRun(waiting.run.id);
		expect(structurallyRejected.status).toBe("waiting");
		expect(structurallyRejected.currentStep).toBe("form-draft");
		expect(structurallyRejected.drafts.specification).toBeUndefined();
		expect(
			structurallyRejected.pendingAgentWork?.submissionErrors?.[0],
		).toContain("artifacts.specification/components is not allowed");

		const traceDraft = validDraft();
		delete traceDraft.artifactId;
		await expect(
			kernel.run(waiting.run.id, {
				agent: {
					execute: () => specificationOutput(traceDraft),
				},
				interaction: {
					execute: () => {
						throw new Error("Interaction must not run");
					},
				},
			}),
		).rejects.toBeInstanceOf(AgentSubmissionError);

		const traceRejected = await kernel.store.loadRun(waiting.run.id);
		expect(traceRejected.pendingAgentWork?.submissionErrors?.[0]).toContain(
			"/artifactId is required",
		);
		expect(traceRejected.submissionRejections).toHaveLength(3);

		const retried = await kernel.run(waiting.run.id, {
			agent: {
				execute: ({ step }) => {
					if (step.id === "form-draft") {
						return specificationOutput(validDraft());
					}
					throw new AgentWorkRequiredError();
				},
			},
			interaction: {
				execute: () => {
					throw new Error("Interaction must not run");
				},
			},
		});
		expect(retried.run.status).toBe("waiting");
		expect(retried.run.currentStep).toBe("semantic-review");
		expect(retried.run.drafts.specification).toBeDefined();
	});

	test("returns field-level Interaction contract errors and audits the rejection", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const run = await kernel.createRun(
			"workflow/specification-mvp",
			sampleIntent,
		);

		let rejection: AgentSubmissionError | undefined;
		try {
			await kernel.run(
				run.id,
				adapters({
					"form-draft": [specificationOutput(validDraft())],
					"semantic-review": [
						{
							clarificationRequest: {
								schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
								id: "todo-behaviour",
								questions: [
									{
										id: "persistence",
										prompt: "刷新后是否保留 Todo？",
										kind: "single-select",
										options: ["保留", "不保留"],
									},
								],
							},
						} as never,
					],
				}),
			);
		} catch (error) {
			if (error instanceof AgentSubmissionError) rejection = error;
			else throw error;
		}

		expect(rejection?.details?.contract).toBe("output.clarificationRequest");
		expect(
			(rejection?.details?.issues as JsonObject[] | undefined)?.[0],
		).toMatchObject({
			path: "questions.0.options.0",
		});
		const persisted = await kernel.store.loadRun(run.id);
		expect(persisted.status).toBe("waiting");
		expect(persisted.currentStep).toBe("semantic-review");
		expect(persisted.submissionRejections).toHaveLength(1);
		const auditedError = persisted.submissionRejections[0]?.error;
		expect(auditedError).toMatchObject({
			code: "INVALID_AGENT_SUBMISSION",
			details: {
				contract: "output.clarificationRequest",
			},
		});
		expect(
			(auditedError?.details?.issues as JsonObject[] | undefined)?.[0],
		).toMatchObject({
			path: "questions.0.options.0",
		});
	});

	test("rejects an output Artifact definition without an instance schema", async () => {
		const root = await fixtureWorkspace();
		const artifactPath = join(
			root,
			"workflows/stages/specification/artifacts/output-specification.yaml",
		);
		const artifact = await readFile(artifactPath, "utf8");
		await writeFile(
			artifactPath,
			artifact.replace("\ninstanceSchema:\n", "\nunknownSchema:\n"),
		);

		await expect(
			new Resolver(root, createDefaultRuleRegistry()).resolve(
				"workflow/specification-mvp",
			),
		).rejects.toThrow(/artifact contains unsupported field unknownSchema/);
	});

	test("rejects invalid Rule config while resolving a Gate declaration", async () => {
		const root = await fixtureWorkspace();
		const gatePath = join(
			root,
			"workflows/stages/specification/gates/specification.yaml",
		);
		const gate = await readFile(gatePath, "utf8");
		await writeFile(
			gatePath,
			gate.replace(
			"ruleRef: kernel.rule/schema-conformance",
			"ruleRef: kernel.rule/schema-conformance\n    config: invalid",
			),
		);
		await expect(
			new Resolver(root, createDefaultRuleRegistry()).resolve(
				"workflow/specification-mvp",
			),
		).rejects.toThrow(
			"gate.rules[0].config must be an object",
		);
	});

	test("waits for Interaction input and resumes with the persisted Run Definition", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const run = await kernel.createRun(
			"workflow/specification-mvp",
			sampleIntent,
		);
		const waiting = await kernel.run(
			run.id,
			adapters({
				"form-draft": [specificationOutput(validDraft("账单导出"))],
				"semantic-review": [
					{
						clarificationRequest: {
							schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
							id: "export-range",
							questions: [
								{
									id: "range",
									prompt: "需要导出哪个时间范围？",
									kind: "text",
									required: true,
								},
							],
						},
					},
				],
			}),
		);
		expect(waiting.run.status).toBe("waiting");
		expect(waiting.run.currentStep).toBe("semantic-review");
		expect(waiting.run.pendingInteraction).toEqual({
			schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
			id: "export-range",
			questions: [
				{
					id: "range",
					prompt: "需要导出哪个时间范围？",
					kind: "text",
					required: true,
				},
			],
		});

		await expect(
			kernel.run(
				run.id,
				adapters(
					{},
					{
						clarification: [
							{
								response: {
									schemaVersion: INTERACTION_RESPONSE_SCHEMA_VERSION,
									requestId: "export-range",
									answers: {
										range: "最近十二个月",
										unknownQuestion: "不应被接受",
									},
								},
							},
						],
					},
				),
			),
		).rejects.toBeInstanceOf(InteractionSubmissionError);
		const interactionRejected = await kernel.store.loadRun(run.id);
		expect(interactionRejected.pendingClarification?.sourceStep).toBe(
			"semantic-review",
		);

		const stagePath = join(
			root,
			"workflows/stages/specification/specification.yaml",
		);
		await writeFile(stagePath, "this later declaration is invalid");

		const resumed = await kernel.run(
			run.id,
			adapters(
				{
					"form-draft": [specificationOutput(validDraft("账单导出"))],
					"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
				},
				{
					clarification: [
						{
							response: {
								schemaVersion: INTERACTION_RESPONSE_SCHEMA_VERSION,
								requestId: "export-range",
								answers: { range: "最近十二个月" },
							},
						},
					],
				},
			),
		);
		expect(resumed.run.status).toBe("completed");
		expect(resumed.artifacts?.specification).toBeDefined();
		expect(resumed.run.definitionId).toBe(run.definitionId);
	});

	test("rejects a Review submission without a disposition or clarification", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		await expect(
			kernel.start(
				"workflow/specification-mvp",
				sampleIntent,
				adapters({
					"form-draft": [specificationOutput(validDraft())],
					"semantic-review": [{}],
				}),
			),
		).rejects.toBeInstanceOf(AgentSubmissionError);

		const runRoot = join(root, ".loom/kernel-runs");
		const [runId] = await readdir(runRoot);
		const persisted = await kernel.store.loadRun(runId as string);
		expect(persisted.currentStep).toBe("semantic-review");
		expect(persisted.pendingAgentWork?.submissionErrors?.[0]).toContain(
			"did not return its declared Result",
		);
	});

	test("rejects unknown declaration fields", async () => {
		const root = await fixtureWorkspace();
		const stagePath = join(
			root,
			"workflows/stages/specification/specification.yaml",
		);
		await writeFile(
			stagePath,
			`${await readFile(stagePath, "utf8")}\nundeclaredField: true\n`,
		);
		await expect(
			new Resolver(root, createDefaultRuleRegistry()).resolve(
				"workflow/specification-mvp",
			),
		).rejects.toThrow(/stage contains unsupported field undeclaredField/);
	});

	test("rejects the removed Gate onRejected declaration", async () => {
		const root = await fixtureWorkspace();
		const stagePath = join(
			root,
			"workflows/stages/specification/specification.yaml",
		);
		const stage = await readFile(stagePath, "utf8");
		await writeFile(
			stagePath,
			stage.replace(
				"    next: complete",
				"    next: complete\n    onRejected: form-draft",
			),
		);
		await expect(
			new Resolver(root, createDefaultRuleRegistry()).resolve(
				"workflow/specification-mvp",
			),
		).rejects.toThrow(
			"stage.steps.quality-gate contains unsupported field onRejected",
		);
	});

	test("rejects the removed executable Step onFailure declaration", async () => {
		const root = await fixtureWorkspace();
		const stagePath = join(
			root,
			"workflows/stages/specification/specification.yaml",
		);
		const stage = await readFile(stagePath, "utf8");
		await writeFile(
			stagePath,
			stage.replace(
				"    next: semantic-review",
				"    next: semantic-review\n    onFailure: failed",
			),
		);
		await expect(
			new Resolver(root, createDefaultRuleRegistry()).resolve(
				"workflow/specification-mvp",
			),
		).rejects.toThrow(
			"stage.steps.form-draft contains unsupported field onFailure",
		);
	});

	test("rejects the removed decision Step type", async () => {
		const root = await fixtureWorkspace();
		const stagePath = join(
			root,
			"workflows/stages/specification/specification.yaml",
		);
		const stage = await readFile(stagePath, "utf8");
		await writeFile(
			stagePath,
			stage.replace(
				"\n  - id: quality-gate",
				"\n  - id: legacy-decision\n    type: decision\n    sourceStep: semantic-review\n    cases:\n      - when: reviewDisposition == 'accepted'\n        next: quality-gate\n    default: form-draft\n\n  - id: quality-gate",
			),
		);
		await expect(
			new Resolver(root, createDefaultRuleRegistry()).resolve(
				"workflow/specification-mvp",
			),
		).rejects.toThrow("Unsupported Step type decision");
	});

	test("rejects legacy cross-Stage rollback declarations", async () => {
		const root = await fixtureWorkspace();
		const workflowPath = join(root, "workflows/specification-mvp.yaml");
		const workflow = await readFile(workflowPath, "utf8");
		await writeFile(
			workflowPath,
			`${workflow}\nstageTransitions:\n  - from: stage/solution\n    to: stage/specification\n`,
		);
		await expect(
			new Resolver(root, createDefaultRuleRegistry()).resolve(
				"workflow/specification-mvp",
			),
		).rejects.toThrow("workflow contains unsupported field stageTransitions");

		await writeFile(workflowPath, workflow);
		const stagePath = join(
			root,
			"workflows/stages/specification/specification.yaml",
		);
		const stage = await readFile(stagePath, "utf8");
		await writeFile(
			stagePath,
			stage.replace(
				"      needsRevision: form-draft",
				"      needsRevision: form-draft\n      needsSourceRevision: stage/source",
			),
		);
		await expect(
			new Resolver(root, createDefaultRuleRegistry()).resolve(
				"workflow/specification-mvp",
			),
		).rejects.toThrow(
			"stage.steps.semantic-review.review contains unsupported field needsSourceRevision",
		);
	});

	test("rejects the removed needsSourceRevision Review submission", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		await expect(
			kernel.start(
				"workflow/specification-mvp",
				sampleIntent,
				adapters({
					"form-draft": [specificationOutput(validDraft())],
					"semantic-review": [
						{ result: { reviewDisposition: "needsSourceRevision" } },
					],
				}),
			),
		).rejects.toThrow(
			"reviewDisposition must be one of accepted, needsRevision",
		);
		const [runId] = await readdir(join(root, ".loom/kernel-runs"));
		const persisted = await kernel.store.loadRun(runId as string);
		expect(persisted.status).toBe("waiting");
		expect(persisted.currentStep).toBe("semantic-review");
	});

	test("Resolver rejects invalid targets, sources, conditions, and Gate bypasses", async () => {
		const root = await fixtureWorkspace();
		const definition = await new Resolver(
			root,
			createDefaultRuleRegistry(),
		).resolve("workflow/specification-mvp");
		const base = definition.stage.definition;
		const mutate = (
			change: (stage: StageDefinition) => void,
		): StageDefinition => {
			const stage = structuredClone(base);
			change(stage);
			return stage;
		};

		expect(() =>
			validateStageGraph(
				mutate((stage) => {
					const step = stage.steps.find(({ id }) => id === "form-draft");
					if (step?.type === "agent") step.next = "missing-step";
				}),
			),
		).toThrow(/targets missing Step missing-step/);

		expect(() =>
			validateStageGraph(
				mutate((stage) => {
					const step = stage.steps.find(({ id }) => id === "semantic-review");
					if (step?.type === "agent" && step.review)
						step.review.accepted = "missing";
				}),
			),
		).toThrow(/targets missing Step missing/);

		expect(() =>
			validateStageGraph(
				mutate((stage) => {
					const step = stage.steps.find(({ id }) => id === "semantic-review");
					if (step?.type === "agent" && step.clarificationOutput) {
						step.clarificationOutput.resume = "missing-clarification-target";
					}
				}),
			),
		).toThrow(/targets missing Step missing-clarification-target/);

		expect(() =>
			validateStageGraph(
				mutate((stage) => {
					const step = stage.steps.find(({ id }) => id === "form-draft");
					if (step?.type === "agent") step.next = "complete";
				}),
			),
		).toThrow(
			new KernelError(
				"GATE_BYPASS",
				"Step form-draft cannot directly reach complete",
			),
		);
	});

	test("accumulates only verified Artifacts while existing Runs retain pinned Base snapshots", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const pinnedRun = await kernel.createRun(
			"workflow/specification-mvp",
			sampleIntent,
		);

		for (const title of ["第一份规格", "第二份规格"]) {
			const completed = await kernel.start(
				"workflow/specification-mvp",
				sampleIntent,
				adapters({
					"form-draft": [specificationOutput(validDraft(title))],
					"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
				}),
			);
			expect(completed.run.status).toBe("completed");
		}

		const currentBase = await kernel.store.loadBase("base/specification");
		expect(currentBase?.version).toBe(2);
		const currentEntries = currentBase?.document.entries as JsonObject;
		expect(Object.keys(currentEntries)).toHaveLength(2);
		expect(
			Object.values(currentEntries).map((entry) => (entry as JsonObject).value),
		).toEqual([validDraft("第一份规格"), validDraft("第二份规格")]);
		expect(currentBase?.contentDigest).toMatch(/^[0-9a-f]{64}$/);

		const pinnedDefinition = await kernel.store.loadDefinition(pinnedRun.id);
		expect(pinnedDefinition.baseSnapshots.owned.version).toBe(0);
		expect(pinnedDefinition.baseSnapshots.owned.document).toEqual({});
		const waiting = await kernel.run(pinnedRun.id, {
			agent: {
				execute: () => {
					throw new AgentWorkRequiredError();
				},
			},
			interaction: {
				execute: () => {
					throw new Error("Interaction is not expected");
				},
			},
		});
		expect(waiting.run.pendingAgentWork?.ownedBase.version).toBe(0);
		expect(waiting.run.pendingAgentWork?.ownedBase.document).toEqual({});

		const staleCompletion = await kernel.run(
			pinnedRun.id,
			adapters({
				"form-draft": [specificationOutput(validDraft("过期快照规格"))],
				"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
			}),
		);
		expect(staleCompletion.run.status).toBe("failed");
		expect(staleCompletion.run.failureReason).toContain(
			"Base base/specification changed after Run",
		);
		expect(staleCompletion.run.completionManifest).toBeUndefined();
		expect((await kernel.store.loadBase("base/specification"))?.version).toBe(
			2,
		);
		expect(
			await kernel.store.loadBaseLedger("base/specification"),
		).toHaveLength(2);
	});

	test("rejects undeclared Base access and Base writes by a non-owner Stage", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		await expect(
			kernel.createRun("workflow/specification-mvp", sampleIntent, 0, {
				"base/solution": emptyBaseSnapshot("base/solution"),
			}),
		).rejects.toThrow(
			"Stage stage/specification does not declare Base dependency base/solution",
		);

		const run = await kernel.createRun(
			"workflow/specification-mvp",
			sampleIntent,
		);
		const definition = await kernel.store.loadDefinition(run.id);
		const publication = {
			artifacts: { specification: validDraft() },
			artifactRefs: {
				specification: "artifact/output-specification",
			},
			gateResults: {
				specification: { verified: true, rules: [] },
			},
			baseDocument: {},
			mergeContract: definition.baseMergeContract,
		};
		const nonOwnerDefinition = structuredClone(definition);
		nonOwnerDefinition.stage.ref = "stage/solution";
		await expect(
			kernel.store.publishCompletion(run, nonOwnerDefinition, publication),
		).rejects.toThrow(
			"Stage stage/solution cannot write base/specification; only stage/specification owns it",
		);
		await expect(
			kernel.store.publishCompletion(run, definition, {
				...publication,
				gateResults: {
					specification: { verified: false, rules: [] },
				},
			}),
		).rejects.toThrow(
			"Base base/specification cannot merge unverified Artifact output specification",
		);
		expect(await kernel.store.loadBase("base/specification")).toBeUndefined();
		expect(await kernel.store.loadBaseLedger("base/specification")).toEqual([]);
		expect(run.completionManifest).toBeUndefined();
		await expect(
			kernel.store.loadArtifacts(run.id, ["specification"]),
		).rejects.toThrow("has no published Completion Manifest");
	});

	test("accepts only a candidate document from a pinned Base merge contract", async () => {
		const root = await fixtureWorkspace();
		const stagePath = join(
			root,
			"workflows",
			"stages",
			"specification",
			"specification.yaml",
		);
		const contractRef = "kernel.base-merge/test-candidate";
		await writeFile(
			stagePath,
			(await readFile(stagePath, "utf8")).replace(
				"kernel.base-merge/provisional-artifact-collection",
				contractRef,
			),
		);
		const contract: BaseMergeContract = {
			ref: contractRef,
			version: "test-1",
			merge(context) {
				return {
					composedCandidate: {
						previousVersion: context.current.version,
						runId: context.runId,
						sourceArtifactIds: context.artifacts.map(({ id }) => id),
					},
				};
			},
		};
		const contracts = new Map(createDefaultBaseMergeContractRegistry());
		contracts.set(contract.ref, contract);
		const kernel = new Kernel(root, { baseMergeContracts: contracts });
		const outcome = await kernel.start(
			"workflow/specification-mvp",
			sampleIntent,
			adapters({
				"form-draft": [specificationOutput(validDraft())],
				"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
			}),
		);

		expect(outcome.run.status).toBe("completed");
		expect(outcome.baseSnapshot?.document).toEqual({
			composedCandidate: {
				previousVersion: 0,
				runId: outcome.run.id,
				sourceArtifactIds: [`${outcome.run.id}/specification@1`],
			},
		});
		const ledger = await kernel.store.loadBaseLedger("base/specification");
		expect(ledger).toHaveLength(1);
		expect(ledger[0]?.mergeContract).toMatchObject({
			ref: contractRef,
			version: "test-1",
			digest: expect.stringMatching(/^[0-9a-f]{64}$/),
		});
	});

	test("rejects an invalid merge candidate without publishing partial state", async () => {
		const root = await fixtureWorkspace();
		const stagePath = join(
			root,
			"workflows",
			"stages",
			"specification",
			"specification.yaml",
		);
		const contractRef = "kernel.base-merge/invalid-candidate";
		await writeFile(
			stagePath,
			(await readFile(stagePath, "utf8")).replace(
				"kernel.base-merge/provisional-artifact-collection",
				contractRef,
			),
		);
		const contract: BaseMergeContract = {
			ref: contractRef,
			version: "test-1",
			merge() {
				return [] as unknown as JsonObject;
			},
		};
		const contracts = new Map(createDefaultBaseMergeContractRegistry());
		contracts.set(contract.ref, contract);
		const kernel = new Kernel(root, { baseMergeContracts: contracts });
		const outcome = await kernel.start(
			"workflow/specification-mvp",
			sampleIntent,
			adapters({
				"form-draft": [specificationOutput(validDraft())],
				"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
			}),
		);

		expect(outcome.run.status).toBe("failed");
		expect(outcome.run.failureReason).toContain(
			"must yield an object document",
		);
		expect(outcome.run.completionManifest).toBeUndefined();
		expect(await kernel.store.loadBase("base/specification")).toBeUndefined();
		expect(await kernel.store.loadBaseLedger("base/specification")).toEqual([]);
		await expect(
			kernel.store.loadArtifacts(outcome.run.id, ["specification"]),
		).rejects.toThrow("has no published Completion Manifest");
	});
});

describe("Specification to Solution workflow", () => {
	test("rejects a fabricated downstream Base handoff without a published Manifest", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		await expect(
			kernel.createRun(
				"workflow/intent-test",
				{ ...sampleIntent, specification: validDraft() },
				1,
				{
					"base/specification": emptyBaseSnapshot("base/specification"),
				},
			),
		).rejects.toThrow(
			"Base base/specification does not have exactly one published Manifest",
		);
	});

	test("rejects a Workflow that orders a Stage before its Base dependency owner", async () => {
		const root = await fixtureWorkspace();
		const workflowPath = join(root, "workflows", "intent-test.yaml");
		await writeFile(
			workflowPath,
			`schemaVersion: intent-loom.workflow/v1
id: intent-test
sharedArtifacts:
  - artifactRef: artifact/input-intent
    readableBy: [stage/specification, stage/solution]
description: Mapping key position does not define progression.
stages:
  - stage/solution
  - stage/specification
`,
		);

		await expect(
			new Resolver(root, createDefaultRuleRegistry()).resolve(
				"workflow/intent-test",
				0,
			),
		).rejects.toThrow(
			"Stage stage/solution Base dependency base/specification must be owned by an earlier Workflow Stage",
		);
	});

	test("runs intent-test through Specification and Solution", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const solution = {
			plans: [
				{
					id: "PLN-001",
					title: "目标操作方案",
					implementationDesign: "由应用用例协调端口与适配器。",
					change: { kind: "add", impact: "新增目标能力。" },
					decisions: [],
				},
			],
			decisions: [],
		};
		const solutionTests = {
			tests: [
				{
					id: "STEST-001",
					criterionRef: "AC-001",
					scenario: "目标操作成功",
					preconditions: "",
					operation: "执行目标操作",
					expectedResult: "观察目标结果",
					level: "integration",
				},
			],
		};
		const visitedStages: string[] = [];
		let handedOffSpecificationBase: BaseSnapshot | undefined;
		const outcome = await kernel.start(
			"workflow/intent-test",
			sampleIntent,
			adapters({
				"form-draft": [
					(context) => {
						visitedStages.push(context.run.stageRef);
						return specificationOutput(validDraft());
					},
					(context) => {
						visitedStages.push(context.run.stageRef);
						expect(context.run.input.specification).toEqual(validDraft());
						const specificationBase =
							context.definition.baseSnapshots.dependencies[
								"base/specification"
							];
						handedOffSpecificationBase = structuredClone(specificationBase);
						expect(specificationBase?.baseRef).toBe("base/specification");
						expect(specificationBase?.version).toBe(1);
						const referenceEntries = specificationBase?.document
							.entries as JsonObject;
						expect(
							Object.values(referenceEntries).map(
								(entry) => (entry as JsonObject).value,
							),
						).toEqual([validDraft()]);
						return {
							artifacts: { solution, "solution-tests": solutionTests },
						};
					},
				],
				"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
				"technical-review": [
					{
						result: { reviewDisposition: "accepted", feedback: "" },
					},
				],
			}),
		);

		expect(outcome.run.stageRef).toBe("stage/solution");
		expect({
			status: outcome.run.status,
			failureCode: outcome.run.failureCode,
			failureReason: outcome.run.failureReason,
		}).toEqual({
			status: "completed",
			failureCode: undefined,
			failureReason: undefined,
		});
		expect(visitedStages).toEqual(["stage/specification", "stage/solution"]);
		const lineage = await kernel.getLineage(outcome.run.id);
		expect(
			lineage.publishedArtifacts?.map(({ output }) => output).sort(),
		).toEqual(["solution", "solution-tests"]);
		expect(lineage.events.map(({ type }) => type)).toContain("run-created");
		expect(lineage.events.map(({ type }) => type)).toContain("stage-published");
		expect((await kernel.store.loadDefinition(outcome.run.id)).stageIndex).toBe(
			1,
		);
		expect(outcome.artifacts).toEqual({
			solution,
			"solution-tests": solutionTests,
		});
		const manifest = outcome.run.completionManifest;
		expect(manifest?.schemaVersion).toBe("intent-loom.completion-manifest/v1");
		if (!manifest) throw new Error("Completion Manifest was not persisted");
		// The downstream Solution Run receives both the Specification Artifact and
		// the exact Base snapshot produced in the same Specification publication.
		// This is the executable SpecificationHandover contract.
		expect(outcome.run.stageHandoff).toMatchObject({
			sourceStageRef: "stage/specification",
			artifacts: [
				{
					output: "specification",
					ref: "artifact/output-specification",
				},
			],
			base: {
				ref: "base/specification",
				version: handedOffSpecificationBase?.version,
				digest: handedOffSpecificationBase?.contentDigest,
			},
			handoff: {
				baseRef: "base/specification",
				baseVersion: handedOffSpecificationBase?.version,
				baseDigest: handedOffSpecificationBase?.contentDigest,
			},
		});
		expect(manifest.runId).toBe(outcome.run.id);
		expect(manifest.base.ref).toBe("base/solution");
		expect(manifest.base.version).toBe(1);
		expect(manifest.base.digest).toMatch(/^[0-9a-f]{64}$/);
		expect(manifest.artifacts.map(({ ref }) => ref).sort()).toEqual([
			"artifact/output-solution",
			"artifact/output-solution-tests",
		]);
		expect(manifest.artifacts.every(({ version }) => version === 1)).toBe(true);
		expect(
			manifest.artifacts.every(({ digest }) => /^[0-9a-f]{64}$/.test(digest)),
		).toBe(true);
		expect(manifest.handoff).toEqual({
			artifactIds: manifest.artifacts.map(({ id }) => id),
			baseRef: "base/solution",
			baseVersion: 1,
			baseDigest: manifest.base.digest,
		});
		const specificationBase = await kernel.store.loadBase("base/specification");
		expect(specificationBase?.baseRef).toBe("base/specification");
		expect(specificationBase?.ownerStageRef).toBe("stage/specification");
		expect(specificationBase?.version).toBe(1);
		const specificationEntries = specificationBase?.document
			.entries as JsonObject;
		expect(
			Object.values(specificationEntries).map(
				(entry) => (entry as JsonObject).value,
			),
		).toEqual([validDraft()]);
		expect(handedOffSpecificationBase).toEqual(specificationBase);
		const solutionBase = await kernel.store.loadBase("base/solution");
		expect(solutionBase).toMatchObject({
			baseRef: "base/solution",
			ownerStageRef: "stage/solution",
			version: 1,
		});
		const solutionEntries = solutionBase?.document.entries as JsonObject;
		expect(
			Object.values(solutionEntries)
				.map((entry) => (entry as JsonObject).artifactRef)
				.sort(),
		).toEqual(["artifact/output-solution", "artifact/output-solution-tests"]);
		expect(solutionBase?.contentDigest).toBe(manifest.base.digest);

		const specificationLedger =
			await kernel.store.loadBaseLedger("base/specification");
		expect(specificationLedger).toHaveLength(1);
		expect(specificationLedger[0]?.baseVersion).toBe(1);
		expect(specificationLedger[0]?.baseDigest).toBe(
			specificationBase?.contentDigest,
		);
		expect(specificationLedger[0]?.artifact).toMatchObject({
			ref: "artifact/output-specification",
			version: 1,
			digest: expect.stringMatching(/^[0-9a-f]{64}$/),
		});
		expect(specificationLedger[0]?.intent).toMatchObject({
			version: 1,
			digest: expect.stringMatching(/^[0-9a-f]{64}$/),
		});
		expect(specificationLedger[0]?.sourceRunId).toMatch(/^run-/);
		expect(specificationLedger[0]?.mergeContract).toMatchObject({
			ref: "kernel.base-merge/provisional-artifact-collection",
			version: "1",
			digest: expect.stringMatching(/^[0-9a-f]{64}$/),
		});
		expect(specificationLedger[0]?.manifest.id).toBe(
			`completion/${specificationLedger[0]?.sourceRunId}`,
		);

		// A caller cannot splice a different Artifact value into an otherwise valid
		// published handoff. Validation happens before the target Stage is created.
		await expect(
			kernel.createRun(
				"workflow/intent-test",
				{ solution: {} },
				1,
				outcome.baseSnapshot
					? { [outcome.baseSnapshot.baseRef]: outcome.baseSnapshot }
					: {},
				{
					sourceRunId: outcome.run.id,
					sourceStageRef: outcome.run.stageRef,
					sourceDefinitionId: outcome.run.definitionId,
					completionManifestId: manifest.id,
					artifacts: structuredClone(manifest.artifacts),
					base: structuredClone(manifest.base),
					handoff: structuredClone(manifest.handoff),
				},
			),
		).rejects.toThrow("does not match its published digest");

		const solutionLedger = await kernel.store.loadBaseLedger("base/solution");
		expect(solutionLedger).toHaveLength(2);
		expect(solutionLedger.map(({ artifact }) => artifact.ref).sort()).toEqual([
			"artifact/output-solution",
			"artifact/output-solution-tests",
		]);
		expect(
			solutionLedger.every(
				(entry) =>
					entry.baseVersion === 1 &&
					entry.baseDigest === solutionBase?.contentDigest &&
					entry.manifest.id === manifest.id &&
					entry.incorporatedAt === manifest.publishedAt,
			),
		).toBe(true);
		const firstSolutionLedgerEntry = solutionLedger[0];
		if (!firstSolutionLedgerEntry) {
			throw new Error("Solution Base ledger entry was not persisted");
		}
		const reverseTrace = await kernel.store.findBaseMergesForArtifact(
			firstSolutionLedgerEntry.artifact.id,
		);
		expect(reverseTrace).toEqual([firstSolutionLedgerEntry]);
	});

	test("terminates a downstream Base conflict without clarification or rollback", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const specification = validDraft("冲突规格");
		const solution = {
			plans: [
				{
					id: "PLN-001",
					title: "冲突方案",
					implementationDesign: "由应用用例协调端口与适配器。",
					change: { kind: "modify", impact: "与既有约束冲突。" },
					decisions: [],
				},
			],
			decisions: [],
		};
		const solutionTests = {
			tests: [
				{
					id: "STEST-001",
					criterionRef: "AC-001",
					scenario: "冲突场景",
					preconditions: "",
					operation: "执行目标操作",
					expectedResult: "观察冲突",
					level: "integration",
				},
			],
		};
		const visitedStages: string[] = [];
		const outcome = await kernel.start(
			"workflow/intent-test",
			sampleIntent,
			adapters({
				"form-draft": [
					(context) => {
						visitedStages.push(context.run.stageRef);
						return specificationOutput(specification);
					},
					(context) => {
						visitedStages.push(context.run.stageRef);
						return {
							artifacts: { solution, "solution-tests": solutionTests },
						};
					},
				],
				"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
				"technical-review": [
					{
						conflictReport: {
							schemaVersion: CONFLICT_REPORT_SCHEMA_VERSION,
							id: "specification-base-conflict",
							reason:
								"The current Specification contradicts accepted project knowledge.",
							affectedReferences: ["base/specification"],
							affectedArtifacts: ["specification", "solution"],
							questions: [
								{
									id: "authoritative-behaviour",
									prompt: "Which behaviour should remain authoritative?",
								},
							],
							decisionNeeded:
								"Choose the accepted behaviour before starting a new process.",
						},
					},
				],
			}),
		);

		expect(outcome.run.stageRef).toBe("stage/solution");
		expect(outcome.run.status).toBe("conflicted");
		expect(outcome.run.currentStep).toBe("conflict");
		expect(outcome.run.conflictReport).toMatchObject({
			id: "specification-base-conflict",
			affectedReferences: ["base/specification"],
		});
		expect(outcome.run.failureReason).toBeUndefined();
		expect(outcome.run.conflictReportPath).toBe(
			`.loom/kernel-runs/${outcome.run.id}/conflict-report.json`,
		);
		expect(
			JSON.parse(
				await readFile(
					join(root, outcome.run.conflictReportPath as string),
					"utf8",
				),
			),
		).toEqual(outcome.run.conflictReport);
		expect(outcome.run.pendingInteraction).toBeUndefined();
		expect(outcome.run.pendingAgentWork).toBeUndefined();
		expect(outcome.artifacts).toBeUndefined();
		expect(outcome.run.updatedBase).toBeUndefined();
		expect(outcome.run.completionManifest).toBeUndefined();
		expect(visitedStages).toEqual(["stage/specification", "stage/solution"]);
		expect(await kernel.store.loadBase("base/specification")).toMatchObject({
			version: 1,
		});
		expect(await kernel.store.loadBase("base/solution")).toBeUndefined();
		expect(await kernel.store.loadBaseLedger("base/solution")).toEqual([]);
	});

	test("keeps Solution clarification local without reopening Specification", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const specification = validDraft();
		const solution = {
			plans: [
				{
					id: "PLN-001",
					title: "目标操作方案",
					implementationDesign: "由应用用例协调端口与适配器。",
					change: { kind: "add", impact: "新增目标能力。" },
					decisions: [],
				},
			],
			decisions: [],
		};
		const solutionTests = {
			tests: [
				{
					id: "STEST-001",
					criterionRef: "AC-001",
					scenario: "目标操作成功",
					preconditions: "",
					operation: "执行目标操作",
					expectedResult: "观察目标结果",
					level: "integration",
				},
			],
		};
		const visitedStages: string[] = [];
		let confirmedInSolution = false;
		const outcome = await kernel.start(
			"workflow/intent-test",
			sampleIntent,
			adapters(
				{
					"form-draft": [
						(context) => {
							visitedStages.push(context.run.stageRef);
							return specificationOutput(specification);
						},
						(context) => {
							visitedStages.push(context.run.stageRef);
							expect(context.run.input.specification).toEqual(specification);
							return {
								artifacts: { solution, "solution-tests": solutionTests },
							};
						},
						(context) => {
							visitedStages.push(context.run.stageRef);
							confirmedInSolution =
								context.run.confirmations[
									confirmationRef("token-expiry", "minutes")
								]?.answer === "15";
							expect(context.run.input.specification).toEqual(specification);
							return {
								artifacts: { solution, "solution-tests": solutionTests },
							};
						},
					],
					"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
					"technical-review": [
						{
							clarificationRequest: {
								schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
								id: "token-expiry",
								title: "确认验证码失效时间",
								questions: [
									{
										id: "minutes",
										prompt: "验证码多少分钟后失效？",
										kind: "text",
										required: true,
									},
								],
							},
						},
						{
							result: { reviewDisposition: "accepted", feedback: "" },
						},
					],
				},
				{
					clarification: [
						{
							response: {
								schemaVersion: INTERACTION_RESPONSE_SCHEMA_VERSION,
								requestId: "token-expiry",
								answers: { minutes: "15" },
							},
						},
					],
				},
			),
		);

		expect(confirmedInSolution).toBe(true);
		expect(visitedStages).toEqual([
			"stage/specification",
			"stage/solution",
			"stage/solution",
		]);
		expect(outcome.run.stageRef).toBe("stage/solution");
		expect(outcome.run.status).toBe("completed");
	});
});
