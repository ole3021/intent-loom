import { parse, stringify } from "yaml";

import { KernelError } from "../core/errors.ts";

export interface RuntimeValidationIssue {
	path: ReadonlyArray<PropertyKey>;
	message: string;
}

export interface RuntimeSchema<T> {
	safeParse(value: unknown):
		| { success: true; data: T }
		| {
				success: false;
				error: { issues: RuntimeValidationIssue[] };
		  };
}

export interface AuthoredDocumentSchemas<TBase, TArtifact> {
	/** Stable identity supplied by the owning Stage, opaque to the Kernel. */
	id: string;
	baseSchema: RuntimeSchema<TBase>;
	artifactSchema: RuntimeSchema<TArtifact>;
}

export interface AuthoredDocumentContract<TBase, TArtifact, TInitialize>
	extends AuthoredDocumentSchemas<TBase, TArtifact> {
	initialize(input: TInitialize): TBase;
	/** Stage-supplied semantic candidate function called only with validated values. */
	materialize(base: TBase, artifact: TArtifact): TBase;
}

export interface AuthoredDocumentRuntime<TBase, TArtifact, TInitialize> {
	readonly contractId: string;
	initialize(input: TInitialize): TBase;
	parseBaseYaml(content: string): TBase;
	parseArtifactYaml(content: string): TArtifact;
	stringifyBaseYaml(value: unknown): string;
	stringifyArtifactYaml(value: unknown): string;
	materialize(base: unknown, artifact: unknown): TBase;
}

export class AuthoredDocumentRuntimeError extends KernelError {
	constructor(code: string, message: string) {
		super(code, message);
		this.name = "AuthoredDocumentRuntimeError";
	}
}

const serializationOptions = {
	aliasDuplicateObjects: false,
	indent: 2,
	lineWidth: 0,
} as const;

function validated<T>(
	schema: RuntimeSchema<T>,
	value: unknown,
	code: string,
	label: string,
): T {
	const result = schema.safeParse(value);
	if (result.success) return result.data;
	const issues = result.error.issues
		.map(
			({ path, message }) =>
				`${path.length > 0 ? path.join(".") : "$"} ${message}`,
		)
		.join("; ");
	throw new AuthoredDocumentRuntimeError(
		code,
		`${label} does not conform to its registered runtime schema: ${issues}`,
	);
}

/**
 * Creates a YAML authoring and materialization boundary without knowing any
 * Stage-specific fields, identifiers, schema library, or change semantics.
 */
export function createAuthoredDocumentRuntime<TBase, TArtifact, TInitialize>(
	contract: AuthoredDocumentContract<TBase, TArtifact, TInitialize>,
): AuthoredDocumentRuntime<TBase, TArtifact, TInitialize> {
	return {
		contractId: contract.id,
		initialize(input) {
			return validated(
				contract.baseSchema,
				contract.initialize(input),
				"INVALID_INITIAL_BASE",
				`${contract.id} initial Base`,
			);
		},
		parseBaseYaml(content) {
			return validated(
				contract.baseSchema,
				parse(content),
				"INVALID_AUTHORED_BASE",
				`${contract.id} Base YAML`,
			);
		},
		parseArtifactYaml(content) {
			return validated(
				contract.artifactSchema,
				parse(content),
				"INVALID_AUTHORED_ARTIFACT",
				`${contract.id} Artifact YAML`,
			);
		},
		stringifyBaseYaml(value) {
			return stringify(
				validated(
					contract.baseSchema,
					value,
					"INVALID_AUTHORED_BASE",
					`${contract.id} Base`,
				),
				serializationOptions,
			);
		},
		stringifyArtifactYaml(value) {
			return stringify(
				validated(
					contract.artifactSchema,
					value,
					"INVALID_AUTHORED_ARTIFACT",
					`${contract.id} Artifact`,
				),
				serializationOptions,
			);
		},
		materialize(baseInput, artifactInput) {
			const base = validated(
				contract.baseSchema,
				baseInput,
				"INVALID_BASE_SCHEMA",
				`${contract.id} Base`,
			);
			const artifact = validated(
				contract.artifactSchema,
				artifactInput,
				"INVALID_ARTIFACT_SCHEMA",
				`${contract.id} Artifact`,
			);
			return validated(
				contract.baseSchema,
				contract.materialize(base, artifact),
				"INVALID_MATERIALIZED_BASE",
				`${contract.id} materialized Base`,
			);
		},
	};
}
