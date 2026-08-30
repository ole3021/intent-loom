import {
	cloneJson,
	type Executor,
	type ExecutorContext,
	type ExecutorSignal,
	type JsonObject,
	type JsonValue,
} from "#kernel/api";
import type { SolutionCandidate, SolutionRepository } from "../domain/model.ts";
import {
	solutionSemanticDigest,
	validateSolutionPublication,
} from "../domain/policies.ts";

function inputObject(context: ExecutorContext): JsonObject {
	if (
		context.input === null ||
		Array.isArray(context.input) ||
		typeof context.input !== "object"
	) {
		throw new Error("Executor input must be an object.");
	}
	return context.input;
}

export class SolutionConfirmationExecutor implements Executor {
	readonly id = "solution.confirm";
	readonly version = "1.0.0";

	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		const input = inputObject(context);
		const candidate = cloneJson(
			input.candidate as JsonValue,
		) as unknown as SolutionCandidate;
		const decision = input.decision as JsonObject;
		if (decision?.confirmed !== true) {
			return {
				kind: "completed",
				state: "revision_required",
				output: {
					feedback:
						typeof decision?.feedback === "string"
							? decision.feedback
							: "Solution candidate was not confirmed.",
				},
			};
		}
		candidate.confirmation = {
			recorded_at: new Date().toISOString(),
			content_digest: solutionSemanticDigest(candidate),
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

export class SolutionContextExecutor implements Executor {
	readonly id = "solution.load-context";
	readonly version = "1.0.0";
	constructor(private readonly repository: SolutionRepository) {}
	async execute(): Promise<ExecutorSignal> {
		try {
			return {
				kind: "completed",
				state: "complete",
				output: { context: await this.repository.loadContext() },
			};
		} catch (error) {
			return {
				kind: "failed",
				error: {
					code: "SOLUTION_CONTEXT_LOAD_FAILED",
					message:
						error instanceof Error
							? error.message
							: "Unknown context load failure",
				},
			};
		}
	}
}

export class SolutionAlignmentExecutor implements Executor {
	readonly id = "solution.align";
	readonly version = "1.0.0";

	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		const input = inputObject(context);
		const decision = input.decision as JsonObject;
		if (decision?.aligned !== true) {
			return {
				kind: "completed",
				state: "revision_required",
				output: {
					feedback:
						typeof decision?.feedback === "string"
							? decision.feedback
							: "Structure was not aligned.",
				},
			};
		}
		return {
			kind: "completed",
			state: "aligned",
			output: { structure: input.structure as JsonValue },
		};
	}
}

export class SolutionPublicationExecutor implements Executor {
	readonly id = "solution.publish";
	readonly version = "1.0.0";

	constructor(private readonly repository: SolutionRepository) {}

	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		const input = inputObject(context);
		try {
			const candidate = input.candidate as unknown as SolutionCandidate;
			const issues = validateSolutionPublication(candidate);
			if (
				issues.some(
					(issue) =>
						issue.code === "CONFIRMATION_MISSING" ||
						issue.code === "CONFIRMATION_STALE",
				)
			) {
				return {
					kind: "completed",
					state: "semantic_rework_required",
					output: { findings: issues as unknown as JsonValue },
				};
			}
			const result = await this.repository.publish(candidate, {
				runId: context.runId,
				stageId: context.stageId,
				definitionDigest: context.definitionDigest,
			});
			return { kind: "completed", state: "complete", output: { result } };
		} catch (error) {
			if (error instanceof SolutionSemanticError) {
				return {
					kind: "completed",
					state: "semantic_rework_required",
					output: { findings: error.issues as unknown as JsonValue },
				};
			}
			return {
				kind: "failed",
				error: {
					code: "SOLUTION_PUBLICATION_FAILED",
					message:
						error instanceof Error
							? error.message
							: "Unknown publication failure",
				},
			};
		}
	}
}

export class SolutionDesignDebtExecutor implements Executor {
	readonly id = "solution.publish-debt";
	readonly version = "1.0.0";
	constructor(private readonly repository: SolutionRepository) {}
	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		try {
			const result = await this.repository.publishDesignDebt(
				inputObject(context).debt as JsonObject,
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
					code: "SOLUTION_DEBT_PUBLICATION_FAILED",
					message:
						error instanceof Error
							? error.message
							: "Unknown Design Debt failure",
				},
			};
		}
	}
}

export class SolutionSemanticError extends Error {
	constructor(
		readonly issues: Array<{ code: string; path: string; message: string }>,
	) {
		super("Solution candidate requires semantic rework.");
	}
}
