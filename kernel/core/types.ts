import type { ConflictReport } from "../contracts/conflict.ts";
import type {
	ConfirmationRecord,
	InteractionRequest,
	InteractionResponse,
} from "../contracts/interaction.ts";

export type {
	ConflictQuestion,
	ConflictReport,
} from "../contracts/conflict.ts";
export type {
	ConfirmationRecord,
	InteractionOption,
	InteractionQuestion,
	InteractionRequest,
	InteractionResponse,
} from "../contracts/interaction.ts";

export type JsonObject = Record<string, unknown>;
export type StepType = "agent" | "interaction" | "gate";
export type ResultFieldType =
	| "boolean"
	| "string"
	| "number"
	| "object"
	| "array";
export type ResultContract = Record<string, ResultFieldType>;

/** Declares that an Agent Result may carry a host-neutral Interaction Request. */
export interface InteractionOutputContract {
	/** Condition on this Step's declared Result that makes the request mandatory. */
	requiredWhen?: string;
}

/** Declares the Author Step resumed after the Kernel completes clarification. */
export interface ClarificationOutputContract {
	resume: string;
}

export type ReviewDisposition = "accepted" | "needsRevision";

/** Standard Review dispositions and their controlled destinations. */
export interface ReviewRouting {
	accepted: string;
	needsRevision?: string;
}

/** Enables a Review Agent to terminate with a structured conflict report. */
export interface ConflictOutputContract {
	enabled: true;
}

export interface PendingClarification {
	sourceStep: string;
	resumeStep: string;
	request: InteractionRequest;
}

export interface WorkflowDefinition {
	schemaVersion: "intent-loom.workflow/v1";
	id: string;
	description?: string;
	stages: string[];
	/** Artifact access shared explicitly within this Workflow. */
	sharedArtifacts?: Array<{
		artifactRef: string;
		readableBy: string[];
	}>;
}

export interface ArtifactComponentDefinition {
	type?: "array";
	kind: string;
	idPrefix?: string;
	items?: {
		kind: string;
		idPrefix?: string;
	};
}

export interface ArtifactDefinition {
	schemaVersion: string;
	id: string;
	kind: string;
	components?: Record<string, ArtifactComponentDefinition>;
	/** JSON Schema for the Artifact value submitted under a Stage output slot. */
	instanceSchema?: JsonObject;
	/** Valid illustrative value supplied to host Agents with the instance contract. */
	instanceExample?: JsonObject;
}

export interface AgentDefinition {
	name: string;
	description: string;
	skills: string[];
	tools: string[];
	instructions: string;
}

export interface SkillDefinition {
	name: string;
	description: string;
	instructions: string;
}

export interface AgentStep {
	id: string;
	type: "agent";
	agentRef: string;
	/** Named Stage output slots that this Agent must return under `artifacts`. */
	artifactOutputs: string[];
	/** Optional Interaction Request emitted alongside this Step's Result. */
	interactionOutput?: InteractionOutputContract;
	/** Optional Kernel-managed clarification subflow, separate from Review disposition. */
	clarificationOutput?: ClarificationOutputContract;
	/** Standard Review dispositions and their controlled destinations. */
	review?: ReviewRouting;
	/** Optional terminal conflict report, separate from Review and clarification. */
	conflictOutput?: ConflictOutputContract;
	description?: string;
	result?: ResultContract;
	next: string;
}

export interface AgentArtifactSubmissionContract {
	required: true;
	instanceSchema: JsonObject;
	instanceExample?: JsonObject;
}

export interface AgentInteractionSubmissionContract {
	requiredWhen?: string;
	requestSchema: JsonObject;
	requestExample: InteractionRequest;
}

export interface AgentClarificationSubmissionContract {
	requestSchema: JsonObject;
	requestExample: InteractionRequest;
}

export interface AgentConflictSubmissionContract {
	reportSchema: JsonObject;
	reportExample: ConflictReport;
}

export interface AgentSubmissionContract {
	schemaVersion: "intent-loom.agent-output/v1";
	/** Exact value contract for every slot accepted under `output.artifacts`. */
	artifacts: Record<string, AgentArtifactSubmissionContract>;
	result?: ResultContract;
	/** Exact Interaction Request accepted under `output.interaction`. */
	interaction?: AgentInteractionSubmissionContract;
	/** Versioned request accepted instead of a Review disposition. */
	clarificationRequest?: AgentClarificationSubmissionContract;
	/** Versioned terminal conflict report accepted instead of Review or clarification. */
	conflictReport?: AgentConflictSubmissionContract;
}

/** A host-neutral request for an IDE Agent to execute one declared Agent Step. */
export interface AgentWorkRequest {
	schemaVersion: "intent-loom.agent-work/v2";
	id: string;
	stepId: string;
	agentRef: string;
	description?: string;
	instructions: string;
	skills: Record<string, string>;
	input: JsonObject;
	/** Pinned project-level Base owned by this Stage. */
	ownedBase: BaseSnapshot;
	/** Pinned read-only Bases explicitly declared by this Stage. */
	referenceBases: Record<string, BaseSnapshot>;
	/** Current unverified Stage outputs, keyed by the declared output slot. */
	drafts: Record<string, JsonObject>;
	/** Schemas for every named Stage output available to this Agent. */
	artifactSchemas: Record<string, ArtifactDefinition>;
	/** Gate declarations keyed by Gate resource reference. */
	gates: Record<string, GateDefinition>;
	/** Latest rejected Gate results for outputs this Step may revise. */
	gateFeedback?: Record<string, GateResult>;
	/** Explicit user confirmations available as stable Artifact source references. */
	confirmations: Record<string, ConfirmationRecord>;
	/**
	 * Immutable upstream publication binding input Artifacts to reference Bases.
	 * Present for a Stage advanced by the Kernel from an earlier Stage.
	 */
	stageHandoff?: StageHandoff;
	/** Correctable errors from the most recent submission to this Agent Step. */
	submissionErrors?: string[];
	submissionContract: AgentSubmissionContract;
}

export interface InteractionStep {
	id: string;
	type: "interaction";
	/** Agent Step whose `interaction` Result field supplies the request. */
	requestFrom: string;
	description?: string;
	result?: ResultContract;
	next: string;
}

export interface GateStep {
	id: string;
	type: "gate";
	gateRef: string;
	description?: string;
	result?: ResultContract;
	next: string;
}

export type StageStep = AgentStep | InteractionStep | GateStep;

export interface StageDefinition {
	schemaVersion: "intent-loom.stage/v1";
	id: string;
	description?: string;
	inputs: Record<string, { artifactRef: string }>;
	outputs: Record<string, { artifactRef: string }>;
	/** Project-level Base controlled exclusively by this Stage. */
	base: { ref: string; mergeContractRef: string };
	/** Read-only Base dependencies explicitly available to this Stage. */
	baseDependencies: string[];
	controller: "kernel";
	startStep: string;
	steps: StageStep[];
}

export interface GateRuleBinding {
	ruleRef: string;
	config?: JsonObject;
}

export interface GateDefinition {
	schemaVersion: "intent-loom.gate/v2";
	id: string;
	description?: string;
	appliesTo: {
		stageRef: string;
		/** Named Stage output slot governed by this Gate. */
		output: string;
	};
	rules: GateRuleBinding[];
}

export interface LoadedDefinition<T> {
	ref: string;
	path: string;
	digest: string;
	definition: T;
}

export interface RuleSnapshot {
	ref: string;
	version: string;
	digest: string;
}

export interface BaseSnapshot {
	schemaVersion: "intent-loom.base/v1";
	baseRef: string;
	ownerStageRef: string;
	version: number;
	/** Opaque project-level document produced by the pinned merge contract. */
	document: JsonObject;
	contentDigest: string;
	createdAt: string;
}

export interface BaseMergeContractSnapshot {
	ref: string;
	version: string;
	digest: string;
}

export interface BaseMergeArtifact {
	id: string;
	output: string;
	artifactRef: string;
	value: JsonObject;
	contentDigest: string;
}

export interface BaseMergeContext {
	baseRef: string;
	ownerStageRef: string;
	current: Readonly<BaseSnapshot>;
	artifacts: ReadonlyArray<BaseMergeArtifact>;
	runId: string;
	intent: Readonly<JsonObject>;
}

/** Composition extension point; Kernel retains verification, admission, and persistence authority. */
export interface BaseMergeContract {
	ref: string;
	version: string;
	merge(context: BaseMergeContext): Promise<JsonObject> | JsonObject;
}

export interface BaseMergeLedgerEntry {
	schemaVersion: "intent-loom.base-merge-ledger-entry/v1";
	id: string;
	baseRef: string;
	baseVersion: number;
	baseDigest: string;
	mergeContract: BaseMergeContractSnapshot;
	artifact: {
		id: string;
		output: string;
		ref: string;
		version: number;
		digest: string;
		path: string;
	};
	intent: {
		ref: string;
		version: number;
		digest: string;
	};
	sourceRunId: string;
	manifest: { id: string; path: string };
	incorporatedAt: string;
}

export interface CompletionManifest {
	schemaVersion: "intent-loom.completion-manifest/v1";
	id: string;
	runId: string;
	workflowRef: string;
	stageRef: string;
	artifacts: Array<{
		id: string;
		output: string;
		ref: string;
		version: number;
		digest: string;
		path: string;
	}>;
	base: {
		ref: string;
		version: number;
		digest: string;
		path: string;
	};
	ledgerEntries: Array<{ id: string; digest: string; path: string }>;
	handoff: {
		artifactIds: string[];
		baseRef: string;
		baseVersion: number;
		baseDigest: string;
	};
	publishedAt: string;
}

/**
 * Immutable provenance supplied when Kernel advances a completed Stage to the
 * next declared Stage. The downstream Stage receives its actual Artifacts via
 * `RunRecord.input` and its declared Base dependencies via the pinned Run
 * Definition. The manifest descriptors bind those two payloads together, so a
 * downstream Stage can only consume the exact published Artifact/Base pair.
 */
export interface StageHandoff {
	sourceRunId: string;
	sourceStageRef: string;
	sourceDefinitionId: string;
	completionManifestId: string;
	artifacts: CompletionManifest["artifacts"];
	/** The exact published Base snapshot paired with the Artifact outputs. */
	base: CompletionManifest["base"];
	/** Redundant publication summary retained for an inexpensive consistency check. */
	handoff: CompletionManifest["handoff"];
}

/** Immutable lifecycle record; RunRecord remains the current-state projection. */
export interface RunEvent {
	schemaVersion: "intent-loom.run-event/v1";
	sequence: number;
	type:
		| "run-created"
		| "step-transitioned"
		| "run-waiting"
		| "stage-published"
		| "run-conflicted"
		| "run-failed";
	at: string;
	stageRef: string;
	stepId?: string;
	details?: JsonObject;
}

export interface PinnedBaseSnapshots {
	owned: BaseSnapshot;
	dependencies: Record<string, BaseSnapshot>;
}

/** Immutable declarations resolved before project Base snapshots are pinned. */
export interface ResolvedRunDefinition {
	schemaVersion: "intent-loom.run-definition/v2";
	id: string;
	createdAt: string;
	/** Zero-based position in the Workflow's ordered stages list. */
	stageIndex: number;
	workflow: LoadedDefinition<WorkflowDefinition>;
	stage: LoadedDefinition<StageDefinition>;
	artifacts: Record<string, LoadedDefinition<ArtifactDefinition>>;
	gates: Record<string, LoadedDefinition<GateDefinition>>;
	agents: Record<string, LoadedDefinition<AgentDefinition>>;
	skills: Record<string, LoadedDefinition<SkillDefinition>>;
	rules: RuleSnapshot[];
	baseMergeContract: BaseMergeContractSnapshot;
}

/** Complete persisted Run Definition, including exact project Base snapshots. */
export interface RunDefinition extends ResolvedRunDefinition {
	baseSnapshots: PinnedBaseSnapshots;
}

export interface RuleResult {
	ruleRef: string;
	verified: boolean;
	reasons: string[];
}

export interface GateResult {
	verified: boolean;
	rules: RuleResult[];
}

export interface RevisionGuardState {
	fingerprint: string;
	unchangedRejections: number;
	firstRejectedAt: string;
	lastRejectedAt: string;
}

export interface SubmissionRejection {
	sequence: number;
	stepId: string;
	submissionType: "agent" | "interaction";
	error: {
		code: string;
		message: string;
		details?: JsonObject;
	};
	at: string;
}

export interface StepExecutionResult {
	sequence: number;
	stepId: string;
	stepType: StepType;
	status: "succeeded" | "failed";
	output?: JsonObject;
	error?: {
		code: string;
		message: string;
		details?: JsonObject;
	};
	startedAt: string;
	finishedAt: string;
}

export interface RunTransition {
	sequence: number;
	from: string;
	to: string;
	reason: "success" | "complete" | "failed" | "conflict";
	at: string;
}

export type RunStatus =
	| "running"
	| "waiting"
	| "completed"
	| "conflicted"
	| "failed";

export interface RunRecord {
	schemaVersion: "intent-loom.run/v2";
	id: string;
	definitionId: string;
	workflowRef: string;
	stageRef: string;
	currentStep: string;
	input: JsonObject;
	/** Provenance of the immediately preceding declared Stage, if any. */
	stageHandoff?: StageHandoff;
	stepResults: StepExecutionResult[];
	transitions: RunTransition[];
	/** Unverified Stage outputs keyed by their declared output slot. */
	drafts: Record<string, JsonObject>;
	/** Latest Gate result for each governed output slot. */
	gateResults: Record<string, GateResult>;
	/** Persistent non-convergence state keyed by governed output slot. */
	revisionGuards: Record<string, RevisionGuardState>;
	/** Retryable host submissions rejected before a Step could advance. */
	submissionRejections: SubmissionRejection[];
	/** User-confirmed answers keyed by their stable `confirmation/...` source ref. */
	confirmations: Record<string, ConfirmationRecord>;
	/** Updated owning Base snapshot, present only after successful completion. */
	updatedBase?: BaseSnapshot;
	/** Coordinated publication record for Artifacts, Base, and provenance ledger. */
	completionManifest?: CompletionManifest;
	/** Terminal user-facing conflict, distinct from clarification and failure. */
	conflictReport?: ConflictReport;
	conflictReportPath?: string;
	pendingAgentWork?: AgentWorkRequest;
	pendingInteraction?: InteractionRequest;
	/** Kernel-managed clarification awaiting a response before the owner Stage resumes. */
	pendingClarification?: PendingClarification;
	status: RunStatus;
	failureCode?: string;
	failureReason?: string;
	artifactPaths?: Record<string, string>;
	createdAt: string;
	updatedAt: string;
}

export interface AgentExecutionOutput {
	artifacts?: Record<string, JsonObject>;
	result?: JsonObject;
	interaction?: InteractionRequest;
	clarificationRequest?: InteractionRequest;
	conflictReport?: ConflictReport;
}

export interface InteractionExecutionOutput {
	response: InteractionResponse;
	result?: JsonObject;
}

export interface StepExecutionContext<TStep extends StageStep = StageStep> {
	step: TStep;
	run: Readonly<RunRecord>;
	definition: Readonly<RunDefinition>;
}

export interface InteractionExecutionContext
	extends StepExecutionContext<InteractionStep> {
	request: InteractionRequest;
}

export interface ClarificationExecutionContext
	extends StepExecutionContext<AgentStep> {
	request: InteractionRequest;
	resumeStep: string;
}

export interface RuleContext {
	draft: JsonObject;
	artifact: ArtifactDefinition;
	/** Materialized source records available to this Run, keyed by stable ref. */
	sources: Record<string, JsonObject>;
	config?: JsonObject;
}

export interface KernelRule {
	ref: string;
	version: string;
	/** Validates the Rule-specific portion of a Gate declaration. */
	validateConfig?(config: JsonObject | undefined): void;
	evaluate(context: RuleContext): Promise<RuleResult> | RuleResult;
}

export interface RunOutcome {
	run: RunRecord;
	artifacts?: Record<string, JsonObject>;
	baseSnapshot?: BaseSnapshot;
}
