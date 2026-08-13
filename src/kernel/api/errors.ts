import type { JsonObject } from "./json.ts";

export class KernelError extends Error {
	constructor(
		readonly code: string,
		message: string,
		readonly details?: JsonObject,
	) {
		super(message);
		this.name = "KernelError";
	}
}

export interface RunError {
	code: string;
	message: string;
	details?: JsonObject;
}
