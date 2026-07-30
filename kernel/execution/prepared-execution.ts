import { resolve } from "node:path";

import { IntentTestError } from "../contracts/errors.ts";
import type {
	CompleteIntentTestInput,
	ExecutionRequestRecord,
	IntentInputContent,
	PrepareIntentTestInput,
	RecordValue,
} from "../contracts/types.ts";
import { readExecutionJson, verifyRuntimeSnapshot } from "./execution-store.ts";

function inputTextArray(value: unknown, label: string): string[] {
	if (
		!Array.isArray(value) ||
		value.some((item) => typeof item !== "string" || item.trim() === "")
	) {
		throw new IntentTestError(
			"INVALID_INTENT_INPUT",
			`${label} must be a string array`,
		);
	}
	return value as string[];
}

function rejectUnknownKeys(
	value: Record<string, unknown>,
	allowed: string[],
	label: string,
): void {
	const unknown = Object.keys(value).find((key) => !allowed.includes(key));
	if (unknown) {
		throw new IntentTestError(
			"INVALID_INTENT_INPUT",
			`${label} contains unsupported field ${unknown}`,
		);
	}
}

function isRecord(value: unknown): value is RecordValue {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeIntentInput(
	value: PrepareIntentTestInput["intent"],
): IntentInputContent {
	if (typeof value === "string") {
		if (value.trim() === "") {
			throw new IntentTestError("MISSING_INTENT", "Intent must not be empty");
		}
		return { originalRequest: value };
	}
	if (!isRecord(value)) {
		throw new IntentTestError(
			"INVALID_INTENT_INPUT",
			"IntentInput must be text or an object",
		);
	}
	rejectUnknownKeys(
		value,
		["originalRequest", "references", "attachments", "metadata"],
		"IntentInput",
	);
	if (
		typeof value.originalRequest !== "string" ||
		value.originalRequest.trim() === ""
	) {
		throw new IntentTestError(
			"MISSING_INTENT",
			"IntentInput.originalRequest must not be empty",
		);
	}
	const intentInput: IntentInputContent = {
		originalRequest: value.originalRequest,
	};
	for (const field of ["references", "attachments"] as const) {
		if (value[field] !== undefined) {
			intentInput[field] = inputTextArray(value[field], `IntentInput.${field}`);
		}
	}
	if (value.metadata !== undefined) {
		if (!isRecord(value.metadata)) {
			throw new IntentTestError(
				"INVALID_INTENT_INPUT",
				"IntentInput.metadata must be an object",
			);
		}
		const metadata = value.metadata;
		rejectUnknownKeys(
			metadata,
			["constraints", "preferences", "context"],
			"IntentInput.metadata",
		);
		intentInput.metadata = {};
		for (const field of ["constraints", "preferences", "context"] as const) {
			if (metadata[field] !== undefined) {
				intentInput.metadata[field] = inputTextArray(
					metadata[field],
					`IntentInput.metadata.${field}`,
				);
			}
		}
	}
	return intentInput;
}

export async function loadPreparedIntentTestExecution(
	input: CompleteIntentTestInput,
): Promise<{ workspaceRoot: string; request: ExecutionRequestRecord }> {
	return loadPreparedSpecificationExecution(input, "test");
}

export async function loadPreparedSpecificationExecution(
	input: CompleteIntentTestInput,
	expectedOperation?: "test" | "feature",
): Promise<{ workspaceRoot: string; request: ExecutionRequestRecord }> {
	const workspaceRoot = resolve(input.workspaceRoot);
	const request = await readExecutionJson(
		workspaceRoot,
		input.executionId,
		"request.json",
	);
	if (
		request.schemaVersion !== "intent-loom.execution-request/v1alpha3" ||
		request.executionId !== input.executionId ||
		(request.operation !== "test" && request.operation !== "feature") ||
		(expectedOperation !== undefined &&
			request.operation !== expectedOperation) ||
		(request.operation === "test" && request.route !== "test") ||
		(request.operation === "feature" && request.route !== "feature-delivery") ||
		request.stage !== "specification" ||
		!isRecord(request.intentInput) ||
		!isRecord(request.workflow) ||
		typeof request.workflow.id !== "string" ||
		typeof request.workflow.path !== "string"
	) {
		throw new IntentTestError(
			"EXECUTION_MISMATCH",
			"Execution is not a matching prepared Specification operation",
		);
	}
	const intentInput = normalizeIntentInput(
		request.intentInput as unknown as IntentInputContent,
	);
	await verifyRuntimeSnapshot(
		workspaceRoot,
		await readExecutionJson(workspaceRoot, input.executionId, "snapshot.json"),
	);
	return {
		workspaceRoot,
		request: { ...request, intentInput } as ExecutionRequestRecord,
	};
}
