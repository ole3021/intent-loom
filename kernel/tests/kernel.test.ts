import { afterEach, describe, expect, test } from "bun:test";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { JsonObject, StageDefinition } from "../core/types.ts";
import {
	AgentSubmissionError,
	AgentWorkRequiredError,
	createDefaultRuleRegistry,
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
			"kernel.rule/identity-integrity",
			"kernel.rule/reference-integrity",
			"kernel.rule/traceability",
			"kernel.rule/required-relations",
		]);
	});

	test("clarifies, revises, re-reviews, and completes with an Artifact", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const revised = validDraft(
			"团队任务看板",
			"项目成员能看到分配给自己的任务",
		);
		(revised.decisions as JsonObject[]).push({
			id: "DEC-001",
			statement: "通知仅发送给任务负责人",
			sourceRefs: ["input-intent"],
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
							result: { requiresClarification: true },
							interaction: {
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
						{ result: { requiresClarification: false } },
					],
				},
				{
					clarification: [
						{
							response: {
								requestId: "notification-scope",
								answers: { scope: "assignee" },
							},
						},
					],
				},
			),
		);

		expect(outcome.run.status).toBe("completed");
		expect(outcome.run.gateResults.specification).toEqual({
			verified: true,
			rules: [],
		});
		expect(outcome.artifacts?.specification).toEqual(revised);
		expect(outcome.run.artifactPaths?.specification).toContain(
			".loom/kernel-artifacts/",
		);
		expect(
			outcome.run.stepResults.filter(({ stepId }) => stepId === "form-draft"),
		).toHaveLength(2);
		expect(
			outcome.run.stepResults.find(({ stepId }) => stepId === "clarification")
				?.output,
		).toEqual({
			response: {
				requestId: "notification-scope",
				answers: { scope: "assignee" },
			},
		});
	});

	test("routes a normal verified:false Gate result back to Draft without an Artifact", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		const outcome = await kernel.start(
			"workflow/specification-mvp",
			sampleIntent,
			adapters({
				"form-draft": [specificationOutput(gateRejectedDraft())],
				"semantic-review": [{ result: { requiresClarification: false } }],
			}),
			{ maxSteps: 5 },
		);

		expect(outcome.run.status).toBe("running");
		expect(outcome.run.currentStep).toBe("form-draft");
		expect(outcome.run.gateResults.specification?.verified).toBe(false);
		expect(outcome.run.gateResults.specification?.rules).toContainEqual({
			ruleRef: "kernel.rule/required-relations",
			verified: false,
			reasons: ["features[0] requires acceptance-criterion"],
		});
		expect(outcome.artifacts).toBeUndefined();
		expect(outcome.run.artifactPaths).toBeUndefined();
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
				"semantic-review": [{ result: { requiresClarification: false } }],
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
					"  - id: gate-decision\n    type: decision\n    sourceStep: quality-gate\n    cases:\n      - when: verified == true\n        next: complete\n    default: form-draft",
					"  - id: gate-decision\n    type: decision\n    sourceStep: quality-gate\n    cases:\n      - when: verified == true\n        next: companion-gate\n    default: form-draft\n\n  - id: companion-gate\n    type: gate\n    gateRef: gate/companion\n    result:\n      verified: boolean\n    next: companion-gate-decision\n    onFailure: failed\n\n  - id: companion-gate-decision\n    type: decision\n    sourceStep: companion-gate\n    cases:\n      - when: verified == true\n        next: complete\n    default: form-draft",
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
				"semantic-review": [{ result: { requiresClarification: false } }],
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

	test("routes Agent execution failure to failed", async () => {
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
		expect(runtimeFailure.run.failureReason).toBe("controlled Agent crashed");
		expect(runtimeFailure.artifacts).toBeUndefined();
		expect(runtimeFailure.run.pendingAgentWork).toBeUndefined();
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
		const traceFeature = (traceDraft.features as JsonObject[])[0] as JsonObject;
		const traceRequirement = (
			traceFeature.requirements as JsonObject[]
		)[0] as JsonObject;
		delete traceRequirement.sourceRefs;
		traceRequirement.trace = ["input-intent"];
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
			"/sourceRefs is required",
		);
		expect(traceRejected.pendingAgentWork?.submissionErrors?.[0]).toContain(
			"/trace is not allowed",
		);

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
				"subjects: [feature, context, criterion]",
				"subjects: invalid",
			),
		);
		await expect(
			new Resolver(root, createDefaultRuleRegistry()).resolve(
				"workflow/specification-mvp",
			),
		).rejects.toThrow(
			"config.subjects must be a non-empty unique string array",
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
						result: { requiresClarification: true },
						interaction: {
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
		expect(waiting.run.currentStep).toBe("clarification");
		expect(waiting.run.pendingInteraction).toEqual({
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
					"semantic-review": [{ result: { requiresClarification: false } }],
				},
				{
					clarification: [
						{
							response: {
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

	test("rejects a required Interaction Request before advancing the Agent Step", async () => {
		const root = await fixtureWorkspace();
		const kernel = new Kernel(root);
		await expect(
			kernel.start(
				"workflow/specification-mvp",
				sampleIntent,
				adapters({
					"form-draft": [specificationOutput(validDraft())],
					"semantic-review": [{ result: { requiresClarification: true } }],
				}),
			),
		).rejects.toBeInstanceOf(AgentSubmissionError);

		const runRoot = join(root, ".loom/kernel-runs");
		const [runId] = await readdir(runRoot);
		const persisted = await kernel.store.loadRun(runId as string);
		expect(persisted.currentStep).toBe("semantic-review");
		expect(persisted.pendingAgentWork?.submissionErrors?.[0]).toContain(
			"must return an Interaction Request",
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
					const step = stage.steps.find(({ id }) => id === "review-decision");
					if (step?.type === "decision") step.sourceStep = "missing";
				}),
			),
		).toThrow(/references missing source missing/);

		expect(() =>
			validateStageGraph(
				mutate((stage) => {
					const step = stage.steps.find(({ id }) => id === "review-decision");
					const firstCase =
						step?.type === "decision" ? step.cases[0] : undefined;
					if (firstCase) {
						firstCase.when = "requiresClarification && true";
					}
				}),
			),
		).toThrow(/Unsupported Decision condition/);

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

		expect(() =>
			validateStageGraph(
				mutate((stage) => {
					const step = stage.steps.find(({ id }) => id === "gate-decision");
					const firstCase =
						step?.type === "decision" ? step.cases[0] : undefined;
					if (firstCase) {
						firstCase.when = "verified == false";
					}
				}),
			),
		).toThrow(/may complete only from verified == true/);
	});
});
