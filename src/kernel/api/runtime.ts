import type { FixedRunDefinition } from "./declarations.ts";
import type { RunError } from "./errors.ts";
import type { JsonObject, JsonValue } from "./json.ts";

export type RunStatus =
	| "running"
	| "waiting"
	| "completed"
	| "failed"
	| "cancelled";

export interface Transition {
	fromStep: string;
	state: string;
	output?: JsonValue;
	input?: JsonValue;
}

export type Pending =
	| {
			id: string;
			kind: "executor";
			stageId: string;
			stepId: string;
			request: JsonValue;
			inputSchema: JsonObject;
			resumeToken: string;
	  }
	| {
			id: string;
			kind: "state";
			stageId: string;
			stepId: string;
			state: string;
			output?: JsonValue;
			inputContract: string;
			inputSchema: JsonObject;
	  };

export interface StepResult {
	state: string;
	output?: JsonValue;
}

export interface RunProjection {
	schemaVersion: "kernel.run/v1";
	id: string;
	runVersion: number;
	definitionId: string;
	definitionDigest: string;
	status: RunStatus;
	stageIndex: number;
	stageId: string;
	stepId: string;
	transitionCount: number;
	workflowInput: JsonValue;
	stageInputs: Record<string, JsonValue>;
	latestStepResults: Record<string, Record<string, StepResult>>;
	stageOutputs: Record<string, JsonValue>;
	currentTransition?: Transition;
	pending?: Pending;
	workflowOutput?: JsonValue;
	metadata: JsonObject;
	error?: RunError;
	eventSequence: number;
	attemptSequence: number;
	createdAt: string;
	updatedAt: string;
}

export interface RunEvent {
	schemaVersion: "kernel.event/v1";
	runId: string;
	sequence: number;
	type: string;
	at: string;
	stageId?: string;
	stepId?: string;
	state?: string;
	data?: JsonObject;
}

export interface AttemptRecord {
	schemaVersion: "kernel.attempt/v1";
	runId: string;
	sequence: number;
	stageId: string;
	stepId: string;
	executorId: string;
	executorVersion: string;
	startedAt: string;
	finishedAt: string;
	outcome: "completed" | "suspended" | "failed";
	state?: string;
	error?: RunError;
}

export interface RunView {
	id: string;
	runVersion: number;
	definitionDigest: string;
	status: RunStatus;
	stageIndex: number;
	stageId: string;
	stepId: string;
	pending?: Pending;
	workflowOutput?: JsonValue;
	error?: RunError;
}

export interface IdempotencyReceipt {
	requestDigest: string;
	runId: string;
	response?: RunView;
}

export interface RunCommit {
	run: RunProjection;
	events: RunEvent[];
	attempts: AttemptRecord[];
	expectedRunVersion?: number;
}

export interface RunStore {
	withLock<T>(scope: string, work: () => Promise<T>): Promise<T>;
	putDefinition(definition: FixedRunDefinition): Promise<void>;
	loadDefinition(digest: string): Promise<FixedRunDefinition>;
	createRun(commit: RunCommit): Promise<void>;
	loadRun(runId: string): Promise<RunProjection>;
	commitRun(commit: RunCommit): Promise<void>;
	getReceipt(
		scope: string,
		key: string,
	): Promise<IdempotencyReceipt | undefined>;
	putReceipt(
		scope: string,
		key: string,
		receipt: IdempotencyReceipt,
	): Promise<void>;
	putObject(value: JsonValue | string, mediaType: string): Promise<string>;
}
