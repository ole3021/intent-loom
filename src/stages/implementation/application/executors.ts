import {
	cloneJson,
	type Executor,
	type ExecutorContext,
	type ExecutorSignal,
	type JsonObject,
	type JsonValue,
} from "#kernel/api";
import type {
	CodeResult,
	ImplementationCandidate,
	ImplementationRepository,
} from "../domain/model.ts";
import {
	implementationSemanticDigest,
	validateImplementationPublication,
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

export class ImplementationConfirmationExecutor implements Executor {
	readonly id = "implementation.confirm";
	readonly version = "1.0.0";

	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		const input = objectInput(context);
		const candidate = cloneJson(
			input.candidate as JsonValue,
		) as unknown as ImplementationCandidate;
		const decision = input.decision as JsonObject;
		if (decision?.confirmed !== true) {
			return {
				kind: "completed",
				state: "revision_required",
				output: {
					feedback:
						typeof decision?.feedback === "string"
							? decision.feedback
							: "Implementation candidate was not confirmed.",
				},
			};
		}
		candidate.confirmation = {
			recorded_at: new Date().toISOString(),
			content_digest: implementationSemanticDigest(candidate),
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

export class ImplementationCodeResultExecutor implements Executor {
	readonly id = "implementation.attach-code-result";
	readonly version = "1.0.0";

	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		const input = objectInput(context);
		const candidate = input.candidate as unknown as ImplementationCandidate;
		const codeResult = input.codeResult as unknown as CodeResult;
		const issues = validateImplementationPublication(
			candidate,
			codeResult,
		).filter((issue) => issue.code === "CODE_RESULT_INVALID");
		if (issues.length > 0)
			return {
				kind: "completed",
				state: "code_result_invalid",
				output: { findings: issues as unknown as JsonValue },
			};
		return {
			kind: "completed",
			state: "code_result_attached",
			output: {
				candidate: candidate as unknown as JsonValue,
				codeResult: codeResult as unknown as JsonValue,
			},
		};
	}
}

export class ImplementationPublicationExecutor implements Executor {
	readonly id = "implementation.publish";
	readonly version = "1.0.0";
	constructor(private readonly repository: ImplementationRepository) {}

	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		const input = objectInput(context);
		try {
			const result = await this.repository.publish(
				input.candidate as unknown as ImplementationCandidate,
				input.codeResult as unknown as CodeResult,
				{
					runId: context.runId,
					stageId: context.stageId,
					definitionDigest: context.definitionDigest,
				},
			);
			return { kind: "completed", state: "complete", output: { result } };
		} catch (error) {
			if (error instanceof ImplementationSemanticError)
				return {
					kind: "completed",
					state: "semantic_rework_required",
					output: { findings: error.issues as unknown as JsonValue },
				};
			return {
				kind: "failed",
				error: {
					code: "IMPLEMENTATION_PUBLICATION_FAILED",
					message:
						error instanceof Error
							? error.message
							: "Unknown publication failure",
				},
			};
		}
	}
}

export class ImplementationFeedbackExecutor implements Executor {
	readonly id = "implementation.publish-feedback";
	readonly version = "1.0.0";
	constructor(private readonly repository: ImplementationRepository) {}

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
					code: "IMPLEMENTATION_FEEDBACK_PUBLICATION_FAILED",
					message:
						error instanceof Error ? error.message : "Unknown feedback failure",
				},
			};
		}
	}
}

export class ImplementationOutcomeExecutor implements Executor {
	readonly id = "implementation.finish";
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
					code: "IMPLEMENTATION_OUTCOME_MISSING",
					message: "No publication or feedback outcome is available.",
				},
			};
		return { kind: "completed", state: "complete", output: { result } };
	}
}

export class ImplementationSemanticError extends Error {
	constructor(
		readonly issues: Array<{ code: string; path: string; message: string }>,
	) {
		super("Implementation candidate requires semantic rework.");
	}
}
