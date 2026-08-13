import {
	cloneJson,
	type Executor,
	type ExecutorContext,
	type ExecutorSignal,
	type ExtensionDefinitionResolver,
	type ExtensionResourceLoader,
	type FixedExtensionBinding,
	type JsonObject,
	type JsonValue,
	sha256,
} from "#kernel/api";
import type {
	SpecificationCandidate,
	SpecificationRepository,
} from "../domain/model.ts";
import { semanticDigest, validateCandidateShape } from "../domain/policies.ts";
import { parseSpecificationCandidate } from "../domain/schema.ts";

export class StaticExtensionDefinitionResolver
	implements ExtensionDefinitionResolver
{
	constructor(
		readonly id: string,
		readonly version = "1.0.0",
	) {}

	async fix(
		config: JsonObject,
		loader: ExtensionResourceLoader,
	): Promise<FixedExtensionBinding> {
		const references = config.resources;
		if (
			references !== undefined &&
			(!Array.isArray(references) ||
				references.some((reference) => typeof reference !== "string"))
		) {
			throw new Error(`${this.id}.resources must be an array of resource IDs.`);
		}
		const resources = await Promise.all(
			(references ?? []).map(async (reference) => {
				const resource = await loader.load(reference as string);
				return { ...resource, digest: sha256(resource.content) };
			}),
		);
		return { id: this.id, version: this.version, config, resources };
	}
}

function objectInput(context: ExecutorContext): JsonObject {
	if (
		context.input === null ||
		Array.isArray(context.input) ||
		typeof context.input !== "object"
	) {
		throw new Error("Executor input must be an object.");
	}
	return context.input;
}

export class SpecificationConfirmationExecutor implements Executor {
	readonly id = "specification.confirm";
	readonly version = "1.0.0";

	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		const input = objectInput(context);
		const shapeIssues = validateCandidateShape(input.candidate);
		if (shapeIssues.length > 0) {
			return {
				kind: "completed",
				state: "revision_required",
				output: { findings: shapeIssues as unknown as JsonValue },
			};
		}
		const candidate = parseSpecificationCandidate(
			cloneJson(input.candidate as JsonValue),
		);
		const decision = input.decision as JsonObject;
		if (decision.confirmed !== true) {
			return {
				kind: "completed",
				state: "revision_required",
				output: {
					feedback:
						typeof decision.feedback === "string"
							? decision.feedback
							: "Candidate was not confirmed.",
				},
			};
		}
		candidate.workflow = { step: "publish" };
		candidate.confirmation = {
			version: 1,
			recorded_at: new Date().toISOString(),
			content_digest: semanticDigest(candidate),
			confirmed_by:
				typeof decision.confirmedBy === "string"
					? decision.confirmedBy
					: undefined,
		};
		return {
			kind: "completed",
			state: "confirmed",
			output: { candidate: candidate as unknown as JsonValue },
		};
	}
}

export class SpecificationPublicationExecutor implements Executor {
	readonly id = "specification.publish";
	readonly version = "1.0.0";

	constructor(private readonly repository: SpecificationRepository) {}

	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		const input = objectInput(context);
		try {
			const result = await this.repository.publish(
				input.candidate as unknown as SpecificationCandidate,
				{
					runId: context.runId,
					stageId: context.stageId,
					definitionDigest: context.definitionDigest,
				},
			);
			return { kind: "completed", state: "complete", output: { result } };
		} catch (error) {
			if (error instanceof SpecificationSemanticError) {
				return {
					kind: "completed",
					state: "semantic_rework_required",
					output: { findings: error.issues as unknown as JsonValue },
				};
			}
			return {
				kind: "failed",
				error: {
					code: "SPECIFICATION_PUBLICATION_FAILED",
					message:
						error instanceof Error
							? error.message
							: "Unknown publication failure",
				},
			};
		}
	}
}

export class SpecificationSemanticError extends Error {
	constructor(
		readonly issues: Array<{ code: string; path: string; message: string }>,
	) {
		super("Specification candidate requires semantic rework.");
	}
}
