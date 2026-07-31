import Ajv2020, {
	type ErrorObject,
	type ValidateFunction,
} from "ajv/dist/2020.js";

import { KernelError } from "../core/errors.ts";
import type { ArtifactDefinition, JsonObject } from "../core/types.ts";

const ajv = new Ajv2020({
	allErrors: true,
	strict: true,
	validateSchema: true,
});
const validators = new WeakMap<JsonObject, ValidateFunction>();

function pointer(path: string): string {
	return path === "" ? "$" : `$${path}`;
}

function formatError(error: ErrorObject): string {
	if (error.keyword === "required") {
		const property = String(error.params.missingProperty);
		return `${pointer(error.instancePath)}/${property} is required`;
	}
	if (error.keyword === "additionalProperties") {
		const property = String(error.params.additionalProperty);
		return `${pointer(error.instancePath)}/${property} is not allowed`;
	}
	return `${pointer(error.instancePath)} ${error.message ?? "is invalid"}`;
}

function compile(schema: JsonObject): ValidateFunction {
	const cached = validators.get(schema);
	if (cached) return cached;
	let validator: ValidateFunction;
	try {
		validator = ajv.compile(schema);
	} catch (error) {
		throw new KernelError(
			"INVALID_ARTIFACT_SCHEMA",
			`Artifact instanceSchema is invalid: ${
				error instanceof Error ? error.message : String(error)
			}`,
			{ cause: error },
		);
	}
	validators.set(schema, validator);
	return validator;
}

export function validateArtifactSchemaDefinition(
	artifact: ArtifactDefinition,
	label: string,
): void {
	const schema = artifact.instanceSchema;
	if (!schema) {
		throw new KernelError(
			"INVALID_ARTIFACT_SCHEMA",
			`${label} must declare instanceSchema`,
		);
	}
	if (schema.type !== "object") {
		throw new KernelError(
			"INVALID_ARTIFACT_SCHEMA",
			`${label}.instanceSchema.type must be object`,
		);
	}
	if (schema.additionalProperties !== false) {
		throw new KernelError(
			"INVALID_ARTIFACT_SCHEMA",
			`${label}.instanceSchema.additionalProperties must be false`,
		);
	}
	const properties =
		typeof schema.properties === "object" &&
		schema.properties !== null &&
		!Array.isArray(schema.properties)
			? (schema.properties as JsonObject)
			: undefined;
	const required = Array.isArray(schema.required)
		? schema.required.filter(
				(value): value is string => typeof value === "string",
			)
		: [];
	for (const component of Object.keys(artifact.components ?? {})) {
		if (!properties || !(component in properties)) {
			throw new KernelError(
				"INVALID_ARTIFACT_SCHEMA",
				`${label}.instanceSchema.properties must declare component ${component}`,
			);
		}
		if (!required.includes(component)) {
			throw new KernelError(
				"INVALID_ARTIFACT_SCHEMA",
				`${label}.instanceSchema.required must include component ${component}`,
			);
		}
	}
	compile(schema);
	if (artifact.instanceExample) {
		const result = validateArtifactInstance(artifact, artifact.instanceExample);
		if (!result.valid) {
			throw new KernelError(
				"INVALID_ARTIFACT_SCHEMA",
				`${label}.instanceExample is invalid: ${result.errors.join("; ")}`,
			);
		}
	}
}

export function validateArtifactInstance(
	artifact: ArtifactDefinition,
	value: unknown,
): { valid: true; errors: [] } | { valid: false; errors: string[] } {
	if (!artifact.instanceSchema) {
		throw new KernelError(
			"INVALID_ARTIFACT_SCHEMA",
			`Artifact ${artifact.id} does not declare instanceSchema`,
		);
	}
	const validator = compile(artifact.instanceSchema);
	if (validator(value)) return { valid: true, errors: [] };
	return {
		valid: false,
		errors: (validator.errors ?? []).map(formatError),
	};
}
