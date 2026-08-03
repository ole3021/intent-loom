import { createDefaultBaseMergeContractRegistry } from "../base/merge-contracts.ts";
import { KernelError } from "../core/errors.ts";
import type {
	BaseMergeContract,
	BaseSnapshot,
	JsonObject,
	KernelRule,
	ResolvedRunDefinition,
	RunDefinition,
	RunOutcome,
	RunRecord,
	StageHandoff,
} from "../core/types.ts";
import { Resolver } from "../definitions/resolver.ts";
import { GateRunner } from "../governance/gate-runner.ts";
import {
	createDefaultRuleRegistry,
	validateRuleRegistryForDefinition,
} from "../governance/rules.ts";
import {
	createRunId,
	emptyBaseSnapshot,
	RunStore,
	sha256,
	stableJson,
} from "../persistence/run-store.ts";
import type { KernelAdapters } from "../ports/adapters.ts";
import { type RunnerOptions, StepGraphRunner } from "./step-graph-runner.ts";

function isObject(value: unknown): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface KernelOptions {
	rules?: ReadonlyMap<string, KernelRule>;
	baseMergeContracts?: ReadonlyMap<string, BaseMergeContract>;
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
	readonly baseMergeContracts: ReadonlyMap<string, BaseMergeContract>;
	readonly resolver: Resolver;
	readonly store: RunStore;

	constructor(projectRoot: string, options: KernelOptions = {}) {
		this.projectRoot = projectRoot;
		this.definitionRoot = options.definitionRoot ?? projectRoot;
		this.rules = options.rules ?? createDefaultRuleRegistry();
		this.baseMergeContracts =
			options.baseMergeContracts ?? createDefaultBaseMergeContractRegistry();
		this.resolver = new Resolver(
			this.definitionRoot,
			this.rules,
			this.baseMergeContracts,
		);
		this.store = new RunStore(this.projectRoot);
	}

	async createRun(
		workflowRef: string,
		input: JsonObject,
		stageIndex = 0,
		handedOffBases: Record<string, BaseSnapshot> = {},
		stageHandoff?: StageHandoff,
	): Promise<RunRecord> {
		if (!isObject(input) || Object.keys(input).length === 0) {
			throw new KernelError(
				"INVALID_STAGE_INPUT",
				"Run input must be a non-empty JSON object",
			);
		}
		const resolved = await this.resolver.resolve(workflowRef, stageIndex);
		const definition = await this.pinBaseSnapshots(resolved, handedOffBases);
		const now = new Date().toISOString();
		const run: RunRecord = {
			schemaVersion: "intent-loom.run/v2",
			id: createRunId(),
			definitionId: definition.id,
			workflowRef: definition.workflow.ref,
			stageRef: definition.stage.ref,
			currentStep: definition.stage.definition.startStep,
			input: structuredClone(input),
			...(stageHandoff ? { stageHandoff: structuredClone(stageHandoff) } : {}),
			stepResults: [],
			transitions: [],
			drafts: {},
			gateResults: {},
			revisionGuards: {},
			submissionRejections: [],
			confirmations: {},
			status: "running",
			createdAt: now,
			updatedAt: now,
		};
		await this.store.create(definition, run);
		await this.store.appendRunEvent(run.id, {
			schemaVersion: "intent-loom.run-event/v1",
			sequence: 1,
			type: "run-created",
			at: now,
			stageRef: run.stageRef,
		});
		return run;
	}

	async getLineage(runId: string) {
		const [run, events] = await Promise.all([
			this.store.loadRun(runId),
			this.store.loadRunEvents(runId),
		]);
		return {
			run,
			events,
			...(run.completionManifest
				? {
						publishedArtifacts: structuredClone(
							run.completionManifest.artifacts,
						),
					}
				: {}),
		};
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
			this.baseMergeContracts,
		);
		const outcome = await runner.run(runId, options);
		if (outcome.run.status !== "completed") return outcome;
		const nextStageIndex = definition.stageIndex + 1;
		if (nextStageIndex >= definition.workflow.definition.stages.length) {
			return outcome;
		}
		const manifest = outcome.run.completionManifest;
		if (!manifest) {
			throw new KernelError(
				"ARTIFACT_NOT_PUBLISHED",
				`Completed Run ${outcome.run.id} has no Completion Manifest for Stage handoff`,
			);
		}
		const handedOffArtifacts = await this.store.loadArtifacts(
			outcome.run.id,
			manifest.artifacts.map(({ output }) => output),
		);
		const nextRun = await this.createRun(
			outcome.run.workflowRef,
			handedOffArtifacts,
			nextStageIndex,
			outcome.baseSnapshot
				? { [outcome.baseSnapshot.baseRef]: outcome.baseSnapshot }
				: {},
			{
				sourceRunId: outcome.run.id,
				sourceStageRef: outcome.run.stageRef,
				sourceDefinitionId: outcome.run.definitionId,
				completionManifestId: manifest.id,
				artifacts: structuredClone(manifest.artifacts),
			},
		);
		return this.run(nextRun.id, adapters, options);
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

	private async pinBaseSnapshots(
		resolved: ResolvedRunDefinition,
		handedOffBases: Record<string, BaseSnapshot>,
	): Promise<RunDefinition> {
		const ownedRef = resolved.stage.definition.base.ref;
		const dependencyRefs = resolved.stage.definition.baseDependencies;
		const declaredRefs = new Set(dependencyRefs);
		const undeclared = Object.keys(handedOffBases).find(
			(baseRef) => !declaredRefs.has(baseRef),
		);
		if (undeclared) {
			throw new KernelError(
				"UNDECLARED_BASE_ACCESS",
				`Stage ${resolved.stage.ref} does not declare Base dependency ${undeclared}`,
			);
		}
		const loadPinned = async (baseRef: string): Promise<BaseSnapshot> => {
			const handedOff = handedOffBases[baseRef];
			const snapshot = handedOff
				? await this.store.loadBaseVersion(
						handedOff.baseRef,
						handedOff.version,
						handedOff.contentDigest,
					)
				: ((await this.store.loadBase(baseRef)) ??
					emptyBaseSnapshot(baseRef, resolved.createdAt));
			if (
				snapshot.schemaVersion !== "intent-loom.base/v1" ||
				snapshot.baseRef !== baseRef ||
				snapshot.ownerStageRef !== `stage/${baseRef.slice("base/".length)}` ||
				!Number.isSafeInteger(snapshot.version) ||
				snapshot.version < 0 ||
				!isObject(snapshot.document) ||
				snapshot.contentDigest !== sha256(stableJson(snapshot.document))
			) {
				throw new KernelError(
					"INVALID_BASE_SNAPSHOT",
					`Pinned Base snapshot does not match ${baseRef}`,
				);
			}
			return structuredClone(snapshot);
		};
		const baseSnapshots = {
			owned: await loadPinned(ownedRef),
			dependencies: Object.fromEntries(
				await Promise.all(
					dependencyRefs.map(async (baseRef) => [
						baseRef,
						await loadPinned(baseRef),
					]),
				),
			),
		};
		return {
			...resolved,
			id: sha256(
				stableJson({
					resolvedDefinitionId: resolved.id,
					baseSnapshots,
				}),
			),
			baseSnapshots,
		};
	}
}
