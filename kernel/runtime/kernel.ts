import { KernelError } from "../core/errors.ts";
import type {
	JsonObject,
	KernelRule,
	RunOutcome,
	RunRecord,
} from "../core/types.ts";
import { Resolver } from "../definitions/resolver.ts";
import { GateRunner } from "../governance/gate-runner.ts";
import {
	createDefaultRuleRegistry,
	validateRuleRegistryForDefinition,
} from "../governance/rules.ts";
import { createRunId, RunStore } from "../persistence/run-store.ts";
import type { KernelAdapters } from "../ports/adapters.ts";
import { type RunnerOptions, StepGraphRunner } from "./step-graph-runner.ts";

function isObject(value: unknown): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface KernelOptions {
	rules?: ReadonlyMap<string, KernelRule>;
	/** Location of the immutable Workflow, Stage, Agent, Gate, and Artifact declarations. */
	definitionRoot?: string;
}

/** Coordinates declared Runs without owning Stage-specific semantics. */
export class Kernel {
	/** Target project in which Run state and generated Artifacts are persisted. */
	readonly projectRoot: string;
	/** Immutable runtime declarations resolved for new Runs. */
	readonly definitionRoot: string;
	readonly rules: ReadonlyMap<string, KernelRule>;
	readonly resolver: Resolver;
	readonly store: RunStore;

	constructor(projectRoot: string, options: KernelOptions = {}) {
		this.projectRoot = projectRoot;
		this.definitionRoot = options.definitionRoot ?? projectRoot;
		this.rules = options.rules ?? createDefaultRuleRegistry();
		this.resolver = new Resolver(this.definitionRoot, this.rules);
		this.store = new RunStore(this.projectRoot);
	}

	async createRun(workflowRef: string, input: JsonObject): Promise<RunRecord> {
		if (!isObject(input) || Object.keys(input).length === 0) {
			throw new KernelError(
				"INVALID_STAGE_INPUT",
				"Run input must be a non-empty JSON object",
			);
		}
		const definition = await this.resolver.resolve(workflowRef);
		const now = new Date().toISOString();
		const run: RunRecord = {
			schemaVersion: "intent-loom.run/v2",
			id: createRunId(),
			definitionId: definition.id,
			workflowRef: definition.workflow.ref,
			stageRef: definition.stage.ref,
			currentStep: definition.stage.definition.startStep,
			input: structuredClone(input),
			stepResults: [],
			transitions: [],
			drafts: {},
			gateResults: {},
			revisionGuards: {},
			status: "running",
			createdAt: now,
			updatedAt: now,
		};
		await this.store.create(definition, run);
		return run;
	}

	async run(
		runId: string,
		adapters: KernelAdapters,
		options: RunnerOptions = {},
	): Promise<RunOutcome> {
		const definition = await this.store.loadDefinition(runId);
		validateRuleRegistryForDefinition(this.rules, definition.rules);
		const runner = new StepGraphRunner(
			this.store,
			new GateRunner(this.rules),
			adapters,
		);
		return runner.run(runId, options);
	}

	async start(
		workflowRef: string,
		input: JsonObject,
		adapters: KernelAdapters,
		options: RunnerOptions = {},
	): Promise<RunOutcome> {
		const run = await this.createRun(workflowRef, input);
		return this.run(run.id, adapters, options);
	}
}
