import { createHash } from "node:crypto";

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export type JsonObject = { [key: string]: JsonValue };

function normalize(value: JsonValue): JsonValue {
	if (Array.isArray(value)) return value.map(normalize);
	if (value !== null && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value)
				.sort(([left], [right]) => left.localeCompare(right))
				.map(([key, item]) => [key, normalize(item)]),
		) as JsonObject;
	}
	return value;
}

export function canonicalJson(value: JsonValue): string {
	return JSON.stringify(normalize(value));
}

export function sha256(value: JsonValue | string): string {
	const content = typeof value === "string" ? value : canonicalJson(value);
	return createHash("sha256").update(content, "utf8").digest("hex");
}

export function cloneJson<T extends JsonValue>(value: T): T {
	return structuredClone(value);
}
