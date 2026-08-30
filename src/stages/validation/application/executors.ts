import {
	cloneJson,
	type Executor,
	type ExecutorContext,
	type ExecutorSignal,
	type JsonObject,
	type JsonValue,
} from "#kernel/api";
import type {
	ValidationCandidate,
	ValidationRepository,
} from "../domain/model.ts";
import {
	type validateValidationPublication,
	validationSemanticDigest,
} from "../domain/policies.ts";

function objectInput(context: ExecutorContext): JsonObject {
	if (
		context.input === null ||
		Array.isArray(context.input) ||
		typeof context.input !== "object"
	)
		throw new Error("Executor input must be an object.");
	return context.input;
}

export class ValidationConfirmationExecutor implements Executor {
	readonly id = "validation.confirm";
	readonly version = "1.0.0";
	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		const input = objectInput(context);
		const candidate = cloneJson(
			input.candidate as JsonValue,
		) as unknown as ValidationCandidate;
		const decision = input.decision as JsonObject;
		if (decision?.confirmed !== true) {
			return {
				kind: "completed",
				state: "revision_required",
				output: {
					feedback:
						typeof decision?.feedback === "string"
							? decision.feedback
							: "Validation candidate was not confirmed.",
				},
			};
		}
		candidate.confirmation = {
			recorded_at: new Date().toISOString(),
			content_digest: validationSemanticDigest(candidate),
			...(typeof decision.confirmedBy === "string"
				? { confirmed_by: decision.confirmedBy }
				: {}),
		};
		return {
			kind: "completed",
			state: "confirmed",
			output: { candidate: candidate as unknown as JsonValue },
		};
	}
}

export class ValidationPublicationExecutor implements Executor {
	readonly id = "validation.publish";
	readonly version = "1.0.0";
	constructor(private readonly repository: ValidationRepository) {}
	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		try {
			const result = await this.repository.publish(
				objectInput(context).candidate as unknown as ValidationCandidate,
				{
					runId: context.runId,
					stageId: context.stageId,
					definitionDigest: context.definitionDigest,
				},
			);
			return { kind: "completed", state: "complete", output: { result } };
		} catch (error) {
			if (error instanceof ValidationSemanticError)
				return {
					kind: "completed",
					state: "semantic_rework_required",
					output: { findings: error.issues as unknown as JsonValue },
				};
			return {
				kind: "failed",
				error: {
					code: "VALIDATION_PUBLICATION_FAILED",
					message:
						error instanceof Error
							? error.message
							: "Unknown publication failure",
				},
			};
		}
	}
}

export class ValidationFeedbackExecutor implements Executor {
	readonly id = "validation.publish-feedback";
	readonly version = "1.0.0";
	constructor(private readonly repository: ValidationRepository) {}
	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		try {
			const result = await this.repository.publishFeedback(
				objectInput(context).feedback as JsonObject,
				{
					runId: context.runId,
					stageId: context.stageId,
					definitionDigest: context.definitionDigest,
				},
			);
			return { kind: "completed", state: "complete", output: { result } };
		} catch (error) {
			return {
				kind: "failed",
				error: {
					code: "VALIDATION_FEEDBACK_PUBLICATION_FAILED",
					message:
						error instanceof Error ? error.message : "Unknown feedback failure",
				},
			};
		}
	}
}

export class ValidationOutcomeExecutor implements Executor {
	readonly id = "validation.finish";
	readonly version = "1.0.0";
	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		const input = objectInput(context);
		const publication = input.publication as JsonObject | undefined;
		const feedback = input.feedback as JsonObject | undefined;
		const result = (publication?.result ?? feedback?.result) as
			| JsonValue
			| undefined;
		if (result === undefined)
			return {
				kind: "failed",
				error: {
					code: "VALIDATION_OUTCOME_MISSING",
					message: "No publication or feedback outcome is available.",
				},
			};
		return { kind: "completed", state: "complete", output: { result } };
	}
}

export class ValidationSemanticError extends Error {
	constructor(
		readonly issues: ReturnType<typeof validateValidationPublication>,
	) {
		super("Validation candidate requires semantic rework.");
	}
}
