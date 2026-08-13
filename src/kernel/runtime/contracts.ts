import Ajv2020, { type ErrorObject } from "ajv/dist/2020.js";
import { type JsonObject, type JsonValue, KernelError } from "#kernel/api";

const ajv = new Ajv2020({ allErrors: true, strict: true });

export function validateContract(
	schema: JsonObject,
	value: JsonValue,
	boundary: string,
): void {
	const validate = ajv.compile(schema);
	if (validate(value)) return;
	throw new KernelError(
		"CONTRACT_VALIDATION_FAILED",
		`Contract validation failed at ${boundary}.`,
		{
			boundary,
			errors: (validate.errors ?? []) as unknown as JsonValue,
		} as JsonObject,
	);
}

export type { ErrorObject };
