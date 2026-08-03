import {
	type AgentExecutionOutput,
	AgentSubmissionError,
	AgentWorkRequiredError,
	type InteractionExecutionOutput,
	InteractionRequiredError,
	type InteractionResponse,
	InteractionSubmissionError,
	interactionResponseExample,
	interactionResponseJsonSchema,
	type JsonObject,
	type KernelOptions,
	type RunOutcome,
	type RunRecord,
} from "../../../kernel/index.ts";
import { createRuntime } from "./index.ts";
import { workflowFor } from "./intent-runtime.ts";

function waitingAgent() {
	return {
		execute(): AgentExecutionOutput {
			throw new AgentWorkRequiredError();
		},
	};
}

function submittedAgent(stepId: string, output: JsonObject) {
	return {
		execute(context: { step: { id: string } }): AgentExecutionOutput {
			if (context.step.id !== stepId) throw new AgentWorkRequiredError();
			return output as AgentExecutionOutput;
		},
	};
}

function waitingInteraction() {
	return {
		execute(): InteractionExecutionOutput {
			throw new InteractionRequiredError();
		},
	};
}

function submittedInteraction(response: InteractionResponse) {
	return {
		execute(): InteractionExecutionOutput {
			return { response };
		},
	};
}

export function summarizeOutcome(outcome: RunOutcome): JsonObject {
	return {
		runId: outcome.run.id,
		status: outcome.run.status,
		currentStep: outcome.run.currentStep,
		...(outcome.run.pendingAgentWork
			? { pendingAgentWork: outcome.run.pendingAgentWork }
			: {}),
		...(outcome.run.pendingInteraction
			? {
					pendingInteraction: outcome.run.pendingInteraction,
					interactionResponseContract: {
						responseSchema: interactionResponseJsonSchema,
						responseExample: interactionResponseExample,
					},
				}
			: {}),
		...(Object.keys(outcome.run.gateResults).length > 0
			? { gateResults: outcome.run.gateResults }
			: {}),
		...(outcome.run.submissionRejections?.length > 0
			? { submissionRejections: outcome.run.submissionRejections }
			: {}),
		...(outcome.run.failureCode
			? { failureCode: outcome.run.failureCode }
			: {}),
		...(outcome.run.failureReason
			? { failureReason: outcome.run.failureReason }
			: {}),
		...(outcome.run.conflictReport
			? { conflictReport: outcome.run.conflictReport }
			: {}),
		...(outcome.run.conflictReportPath
			? { conflictReportPath: outcome.run.conflictReportPath }
			: {}),
		...(outcome.run.completionManifest
			? { completionManifest: outcome.run.completionManifest }
			: {}),
		...(outcome.artifacts ? { artifacts: outcome.artifacts } : {}),
		...(outcome.baseSnapshot
			? { baseSnapshot: outcome.baseSnapshot }
			: outcome.run.updatedBase
				? { baseSnapshot: outcome.run.updatedBase }
				: {}),
	};
}

export class IntentService {
	readonly runtime: ReturnType<typeof createRuntime>;

	constructor(projectRoot: string, options: KernelOptions = {}) {
		this.runtime = createRuntime(projectRoot, options);
	}

	async start(operation: string, intent: string): Promise<JsonObject> {
		return summarizeOutcome(
			await this.runtime.start(
				await workflowFor(operation, this.runtime.definitionRoot),
				{ originalRequest: intent },
				{ agent: waitingAgent(), interaction: waitingInteraction() },
			),
		);
	}

	async submitAgent(
		runId: string,
		stepId: string,
		output: JsonObject,
	): Promise<JsonObject> {
		const run = await this.runtime.store.loadRun(runId);
		this.assertPendingAgent(run, stepId);
		return summarizeOutcome(
			await this.runtime.run(runId, {
				agent: submittedAgent(stepId, output),
				interaction: waitingInteraction(),
			}),
		);
	}

	async respond(
		runId: string,
		response: InteractionResponse,
	): Promise<JsonObject> {
		const run = await this.runtime.store.loadRun(runId);
		if (
			run.status !== "waiting" ||
			!run.pendingInteraction ||
			run.pendingInteraction.id !== response.requestId
		) {
			throw new InteractionSubmissionError(
				`Run ${run.id} is not waiting for Interaction ${response.requestId}`,
			);
		}
		return summarizeOutcome(
			await this.runtime.run(runId, {
				agent: waitingAgent(),
				interaction: submittedInteraction(response),
			}),
		);
	}

	async status(runId: string): Promise<JsonObject> {
		const run = await this.runtime.store.loadRun(runId);
		let artifacts: Record<string, JsonObject> | undefined;
		if (run.status === "completed" && run.artifactPaths) {
			artifacts = await this.runtime.store.loadArtifacts(
				runId,
				Object.keys(run.artifactPaths),
			);
		}
		return summarizeOutcome({ run, ...(artifacts ? { artifacts } : {}) });
	}

	async lineage(runId: string): Promise<JsonObject> {
		const lineage = await this.runtime.getLineage(runId);
		return {
			runId: lineage.run.id,
			stageRef: lineage.run.stageRef,
			...(lineage.run.stageHandoff
				? { stageHandoff: lineage.run.stageHandoff }
				: {}),
			events: lineage.events,
			...(lineage.publishedArtifacts
				? { publishedArtifacts: lineage.publishedArtifacts }
				: {}),
		};
	}

	private assertPendingAgent(run: RunRecord, stepId: string): void {
		if (
			run.status !== "waiting" ||
			!run.pendingAgentWork ||
			run.pendingAgentWork.stepId !== stepId
		) {
			throw new AgentSubmissionError(
				`Run ${run.id} is not waiting for Agent Step ${stepId}`,
			);
		}
	}
}
