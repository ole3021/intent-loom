import {
	type DataMapping,
	type JsonObject,
	type JsonValue,
	KernelError,
	type RunProjection,
} from "#kernel/api";

function readPath(
	root: JsonValue | undefined,
	parts: string[],
): JsonValue | undefined {
	let current = root;
	for (const part of parts) {
		if (Array.isArray(current)) current = current[Number(part)];
		else if (current !== null && typeof current === "object")
			current = current[part];
		else return undefined;
	}
	return current;
}

export function resolveReference(
	reference: string,
	run: RunProjection,
): JsonValue | undefined {
	const [head, ...parts] = reference.slice(1).split(".");
	switch (head) {
		case "workflow":
			if (parts.shift() !== "input") return undefined;
			return readPath(run.workflowInput, parts);
		case "stage":
			if (parts.shift() !== "input") return undefined;
			return readPath(run.stageInputs[run.stageId], parts);
		case "steps": {
			const stepId = parts.shift() ?? "";
			if (parts.shift() !== "output") return undefined;
			return readPath(
				run.latestStepResults[run.stageId]?.[stepId]?.output,
				parts,
			);
		}
		case "stages": {
			const stageId = parts.shift() ?? "";
			if (parts.shift() !== "output") return undefined;
			return readPath(run.stageOutputs[stageId], parts);
		}
		case "transition":
			return readPath(run.currentTransition as unknown as JsonValue, parts);
		case "run":
			if (parts.shift() !== "metadata") return undefined;
			return readPath(run.metadata, parts);
		default:
			return undefined;
	}
}

export function mapReferences(
	mapping: DataMapping,
	run: RunProjection,
): JsonObject {
	const result: JsonObject = {};
	for (const [key, source] of Object.entries(mapping)) {
		const reference = typeof source === "string" ? source : source.from;
		const value = resolveReference(reference, run);
		if (value === undefined && typeof source !== "string" && source.optional)
			continue;
		if (value === undefined) {
			throw new KernelError("REQUIRED_REFERENCE_MISSING", reference);
		}
		result[key] = value;
	}
	return result;
}
