export type JsonObject = Record<string, unknown>;
export type StepType = "agent" | "interaction" | "decision" | "gate";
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
	description?: string;
	result?: ResultContract;
	next: string;
	onFailure: string;
}

export type InteractionQuestionKind =
	| "text"
	| "single-select"
	| "multi-select"
	| "confirm";

export interface InteractionOption {
	label: string;
	value: string;
}

export interface InteractionQuestion {
	id: string;
	prompt: string;
	kind: InteractionQuestionKind;
	options?: InteractionOption[];
	required?: boolean;
}

/** A host-neutral request that an IDE may render as text or native controls. */
export interface InteractionRequest {
	id: string;
	title?: string;
	questions: InteractionQuestion[];
}

export interface InteractionResponse {
	requestId: string;
	answers: Record<string, unknown>;
}

export interface AgentArtifactSubmissionContract {
	required: true;
	instanceSchema: JsonObject;
	instanceExample?: JsonObject;
}

export interface AgentSubmissionContract {
	schemaVersion: "intent-loom.agent-output/v1";
	/** Exact value contract for every slot accepted under `output.artifacts`. */
	artifacts: Record<string, AgentArtifactSubmissionContract>;
	result?: ResultContract;
	interactionOutput?: InteractionOutputContract;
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
	/** Current unverified Stage outputs, keyed by the declared output slot. */
	drafts: Record<string, JsonObject>;
	/** Schemas for every named Stage output available to this Agent. */
	artifactSchemas: Record<string, ArtifactDefinition>;
	/** Gate declarations keyed by Gate resource reference. */
	gates: Record<string, GateDefinition>;
	/** Latest rejected Gate results for outputs this Step may revise. */
	gateFeedback?: Record<string, GateResult>;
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
	onFailure: string;
}

export interface DecisionCase {
	when: string;
	next: string;
}

export interface DecisionStep {
	id: string;
	type: "decision";
	sourceStep: string;
	cases: DecisionCase[];
	default: string;
}

export interface GateStep {
	id: string;
	type: "gate";
	gateRef: string;
	description?: string;
	result?: ResultContract;
	next: string;
	onFailure: string;
}

export type StageStep = AgentStep | InteractionStep | DecisionStep | GateStep;

export interface StageDefinition {
	schemaVersion: "intent-loom.stage/v1";
	id: string;
	description?: string;
	inputs: Record<string, { artifactRef: string }>;
	outputs: Record<string, { artifactRef: string }>;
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

export interface RunDefinition {
	schemaVersion: "intent-loom.run-definition/v2";
	id: string;
	createdAt: string;
	workflow: LoadedDefinition<WorkflowDefinition>;
	stage: LoadedDefinition<StageDefinition>;
	artifacts: Record<string, LoadedDefinition<ArtifactDefinition>>;
	gates: Record<string, LoadedDefinition<GateDefinition>>;
	agents: Record<string, LoadedDefinition<AgentDefinition>>;
	skills: Record<string, LoadedDefinition<SkillDefinition>>;
	rules: RuleSnapshot[];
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

export interface StepExecutionResult {
	sequence: number;
	stepId: string;
	stepType: StepType;
	status: "succeeded" | "failed";
	output?: JsonObject;
	error?: {
		code: string;
		message: string;
	};
	startedAt: string;
	finishedAt: string;
}

export interface RunTransition {
	sequence: number;
	from: string;
	to: string;
	reason:
		| "success"
		| "failure"
		| "decision-case"
		| "decision-default"
		| "complete"
		| "failed";
	at: string;
}

export type RunStatus = "running" | "waiting" | "completed" | "failed";

export interface RunRecord {
	schemaVersion: "intent-loom.run/v2";
	id: string;
	definitionId: string;
	workflowRef: string;
	stageRef: string;
	currentStep: string;
	input: JsonObject;
	stepResults: StepExecutionResult[];
	transitions: RunTransition[];
	/** Unverified Stage outputs keyed by their declared output slot. */
	drafts: Record<string, JsonObject>;
	/** Latest Gate result for each governed output slot. */
	gateResults: Record<string, GateResult>;
	/** Persistent non-convergence state keyed by governed output slot. */
	revisionGuards: Record<string, RevisionGuardState>;
	pendingAgentWork?: AgentWorkRequest;
	pendingInteraction?: InteractionRequest;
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

export interface RuleContext {
	draft: JsonObject;
	artifact: ArtifactDefinition;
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
}
