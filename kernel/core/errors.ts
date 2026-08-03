import type { JsonObject } from "./types.ts";

export interface KernelErrorOptions extends ErrorOptions {
	details?: JsonObject;
}

export class KernelError extends Error {
	readonly code: string;
	readonly details?: JsonObject;

	constructor(code: string, message: string, options?: KernelErrorOptions) {
		super(message, options);
		this.name = "KernelError";
		this.code = code;
		this.details = options?.details;
	}
}

export class InteractionRequiredError extends KernelError {
	constructor(message = "The current interaction requires user input") {
		super("INTERACTION_REQUIRED", message);
		this.name = "InteractionRequiredError";
	}
}

/** Signals that a host must execute the current Agent Step before the Run can continue. */
export class AgentWorkRequiredError extends KernelError {
	constructor(message = "The current Agent Step requires host execution") {
		super("AGENT_WORK_REQUIRED", message);
		this.name = "AgentWorkRequiredError";
	}
}

/** Signals that host-supplied Agent output is invalid and may be corrected. */
export class AgentSubmissionError extends KernelError {
	constructor(message: string, options?: KernelErrorOptions) {
		super("INVALID_AGENT_SUBMISSION", message, options);
		this.name = "AgentSubmissionError";
	}
}

/** Signals that a host-supplied Interaction response may be corrected. */
export class InteractionSubmissionError extends KernelError {
	constructor(message: string, options?: KernelErrorOptions) {
		super("INVALID_INTERACTION_SUBMISSION", message, options);
		this.name = "InteractionSubmissionError";
	}
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
