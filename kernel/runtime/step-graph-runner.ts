import { validateArtifactInstance } from "../artifacts/instance-validator.ts";
import { validateBaseMergeContractSnapshot } from "../base/merge-contracts.ts";
import {
	conflictReportExample,
	conflictReportJsonSchema,
	parseConflictReport,
} from "../contracts/conflict.ts";
import {
	confirmationsFromResponse,
	contractIssues,
	interactionRequestExample,
	interactionRequestJsonSchema,
	parseInteractionRequest,
	parseInteractionResponse,
} from "../contracts/interaction.ts";
import {
	AgentSubmissionError,
	AgentWorkRequiredError,
	errorMessage,
	InteractionRequiredError,
	InteractionSubmissionError,
	KernelError,
} from "../core/errors.ts";
import type {
	AgentExecutionOutput,
	AgentWorkRequest,
	BaseMergeArtifact,
	BaseMergeContract,
	ConflictReport,
	GateResult,
	InteractionRequest,
	InteractionResponse,
	JsonObject,
	ReviewDisposition,
	RunDefinition,
	RunOutcome,
	RunRecord,
	StageStep,
	StepExecutionResult,
} from "../core/types.ts";
import { parseCondition } from "../definitions/resolver.ts";
import type { GateRunner } from "../governance/gate-runner.ts";
import { type RunStore, sha256, stableJson } from "../persistence/run-store.ts";
import type { KernelAdapters } from "../ports/adapters.ts";

function isObject(value: unknown): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorDetails(error: unknown): {
	code: string;
	message: string;
	details?: JsonObject;
} {
	return {
		code: error instanceof KernelError ? error.code : "STEP_EXECUTION_FAILED",
		message: errorMessage(error),
		...(error instanceof KernelError && error.details
			? { details: error.details }
			: {}),
	};
}

function contractError(
	label: string,
	error: unknown,
): { message: string; details?: JsonObject } {
	const issues = contractIssues(error);
	if (issues.length === 0) return { message: errorMessage(error) };
	const issueSummary = issues
		.map(({ path, message }) => `${label}.${path}: ${message}`)
		.join("; ");
	return {
		message: issueSummary,
		details: {
			contract: label,
			issues,
		},
	};
}

function interactionResponseError(path: string, message: string): KernelError {
	return new KernelError("INVALID_INTERACTION_RESPONSE", message, {
		details: {
			contract: "response",
			issues: [{ path, code: "invalid_answer", message }],
		},
	});
}

function assertAllowedKeys(
	value: JsonObject,
	allowed: string[],
	label: string,
): void {
	const unexpected = Object.keys(value).find((key) => !allowed.includes(key));
	if (unexpected) {
		throw new KernelError(
			"INVALID_STEP_RESULT",
			`${label} contains unsupported field ${unexpected}`,
		);
	}
}

function fieldMatches(value: unknown, type: string): boolean {
	if (type === "array") return Array.isArray(value);
	if (type === "object") return isObject(value);
	return typeof value === type;
}

function runSources(run: RunRecord): Record<string, JsonObject> {
	return {
		"input-intent": {
			schemaVersion: "intent-loom.source/input-intent/v1",
			ref: "input-intent",
			value: structuredClone(run.input),
		},
		...Object.fromEntries(
			Object.entries(run.confirmations).map(([ref, confirmation]) => [
				ref,
				structuredClone(confirmation) as unknown as JsonObject,
			]),
		),
	};
}

function validateResultContract(
	step: StageStep,
	output: JsonObject | undefined,
	options: { optional?: boolean; omittedFields?: string[] } = {},
): void {
	if (!step.result) return;
	if (!output) {
		if (options.optional) return;
		throw new KernelError(
			"INVALID_STEP_RESULT",
			`Step ${step.id} did not return its declared Result`,
		);
	}
	for (const [field, type] of Object.entries(step.result)) {
		if (
			output[field] === undefined &&
			(options.optional || options.omittedFields?.includes(field))
		) {
			continue;
		}
		if (!fieldMatches(output[field], type)) {
			throw new KernelError(
				"INVALID_STEP_RESULT",
				`Step ${step.id} Result field ${field} must be ${type}`,
			);
		}
	}
	for (const reserved of ["next", "route", "goto", "target"]) {
		if (reserved in output) {
			throw new KernelError(
				"INVALID_STEP_RESULT",
				`Step ${step.id} Result cannot contain routing field ${reserved}`,
			);
		}
	}
}

function validateAgentOutput(
	step: Extract<StageStep, { type: "agent" }>,
	value: unknown,
	definition: RunDefinition,
): AgentExecutionOutput {
	if (!isObject(value)) {
		throw new AgentSubmissionError(
			`Agent Step ${step.id} must return an object`,
		);
	}
	const unexpectedEnvelopeField = Object.keys(value).find(
		(key) =>
			key !== "artifacts" &&
			key !== "result" &&
			(key !== "interaction" || !step.interactionOutput) &&
			(key !== "clarificationRequest" || !step.clarificationOutput) &&
			(key !== "conflictReport" || !step.conflictOutput),
	);
	if (unexpectedEnvelopeField) {
		throw new AgentSubmissionError(
			`Agent Step ${step.id} contains unsupported envelope field ${unexpectedEnvelopeField}`,
		);
	}
	let artifacts: Record<string, JsonObject> | undefined;
	if (value.artifacts !== undefined) {
		if (!isObject(value.artifacts)) {
			throw new AgentSubmissionError(
				`Agent Step ${step.id} artifacts must be an object`,
			);
		}
		artifacts = {};
		for (const [slot, artifact] of Object.entries(value.artifacts)) {
			if (!step.artifactOutputs.includes(slot)) {
				throw new AgentSubmissionError(
					`Agent Step ${step.id} cannot write Artifact output ${slot}`,
				);
			}
			if (!isObject(artifact)) {
				throw new AgentSubmissionError(
					`Agent Step ${step.id} Artifact output ${slot} must be an object`,
				);
			}
			artifacts[slot] = artifact;
		}
	}
	for (const slot of step.artifactOutputs) {
		if (!artifacts?.[slot]) {
			throw new AgentSubmissionError(
				`Agent Step ${step.id} must return Artifact output ${slot}`,
			);
		}
	}
	if (step.artifactOutputs.length === 0 && value.artifacts !== undefined) {
		throw new AgentSubmissionError(
			`Agent Step ${step.id} does not declare Artifact outputs`,
		);
	}
	if (value.result !== undefined && !isObject(value.result)) {
		throw new AgentSubmissionError(
			`Agent Step ${step.id} result must be an object`,
		);
	}
	if (!step.result && value.result !== undefined) {
		throw new AgentSubmissionError(
			`Agent Step ${step.id} does not declare a Result`,
		);
	}
	let interaction: InteractionRequest | undefined;
	if (value.interaction !== undefined) {
		if (!step.interactionOutput) {
			throw new AgentSubmissionError(
				`Agent Step ${step.id} does not declare an Interaction output`,
			);
		}
		try {
			interaction = parseInteractionRequest(value.interaction);
		} catch (error) {
			const contractFailure = contractError("output.interaction", error);
			throw new AgentSubmissionError(contractFailure.message, {
				cause: error,
				details: contractFailure.details,
			});
		}
	}
	let clarificationRequest: InteractionRequest | undefined;
	if (value.clarificationRequest !== undefined) {
		if (!step.clarificationOutput) {
			throw new AgentSubmissionError(
				`Agent Step ${step.id} does not declare a Clarification output`,
			);
		}
		try {
			clarificationRequest = parseInteractionRequest(
				value.clarificationRequest,
			);
		} catch (error) {
			const contractFailure = contractError(
				"output.clarificationRequest",
				error,
			);
			throw new AgentSubmissionError(contractFailure.message, {
				cause: error,
				details: contractFailure.details,
			});
		}
	}
	let conflictReport: ConflictReport | undefined;
	if (value.conflictReport !== undefined) {
		if (!step.conflictOutput) {
			throw new AgentSubmissionError(
				`Agent Step ${step.id} does not declare a Conflict output`,
			);
		}
		try {
			conflictReport = parseConflictReport(value.conflictReport);
		} catch (error) {
			const contractFailure = contractError("output.conflictReport", error);
			throw new AgentSubmissionError(contractFailure.message, {
				cause: error,
				details: contractFailure.details,
			});
		}
		const declaredBases = Object.keys(definition.baseSnapshots.dependencies);
		const undeclaredReference = conflictReport.affectedReferences.find(
			(reference) =>
				!declaredBases.some(
					(baseRef) =>
						reference === baseRef || reference.startsWith(`${baseRef}#`),
				),
		);
		if (undeclaredReference) {
			throw new AgentSubmissionError(
				`Conflict Report ${conflictReport.id} references undeclared Base ${undeclaredReference}`,
			);
		}
		const declaredArtifacts = new Set([
			...Object.keys(definition.stage.definition.inputs),
			...Object.keys(definition.stage.definition.outputs),
			...Object.values(definition.stage.definition.inputs).map(
				({ artifactRef }) => artifactRef,
			),
			...Object.values(definition.stage.definition.outputs).map(
				({ artifactRef }) => artifactRef,
			),
		]);
		const undeclaredArtifact = conflictReport.affectedArtifacts.find(
			(artifact) => !declaredArtifacts.has(artifact),
		);
		if (undeclaredArtifact) {
			throw new AgentSubmissionError(
				`Conflict Report ${conflictReport.id} references undeclared Artifact ${undeclaredArtifact}`,
			);
		}
	}
	const output = {
		...(artifacts ? { artifacts } : {}),
		...(value.result ? { result: value.result } : {}),
		...(interaction ? { interaction } : {}),
		...(clarificationRequest ? { clarificationRequest } : {}),
		...(conflictReport ? { conflictReport } : {}),
	};
	try {
		if (step.review) {
			if (output.result && "outcome" in output.result) {
				throw new KernelError(
					"INVALID_REVIEW_RESULT",
					`Review Step ${step.id} uses legacy Result field outcome; use reviewDisposition`,
				);
			}
			if (output.result && "needsSourceRevision" in output.result) {
				throw new KernelError(
					"INVALID_REVIEW_RESULT",
					`Review Step ${step.id} uses removed upstream revision output needsSourceRevision`,
				);
			}
			if (conflictReport && clarificationRequest) {
				throw new KernelError(
					"INVALID_REVIEW_RESULT",
					`Review Step ${step.id} cannot return conflictReport with clarificationRequest`,
				);
			}
			if (conflictReport) {
				if (output.result?.reviewDisposition !== undefined) {
					throw new KernelError(
						"INVALID_REVIEW_RESULT",
						`Review Step ${step.id} cannot return reviewDisposition with conflictReport`,
					);
				}
				validateResultContract(step, output.result, {
					optional: true,
					omittedFields: ["reviewDisposition"],
				});
			} else if (clarificationRequest) {
				if (output.result?.reviewDisposition !== undefined) {
					throw new KernelError(
						"INVALID_REVIEW_RESULT",
						`Review Step ${step.id} cannot return reviewDisposition with clarificationRequest`,
					);
				}
				validateResultContract(step, output.result, {
					optional: true,
					omittedFields: ["reviewDisposition"],
				});
			} else {
				validateResultContract(step, output.result);
				const disposition = output.result?.reviewDisposition;
				const supported: ReviewDisposition[] = ["accepted", "needsRevision"];
				if (
					typeof disposition !== "string" ||
					!supported.includes(disposition as ReviewDisposition)
				) {
					throw new KernelError(
						"INVALID_REVIEW_RESULT",
						`Review Step ${step.id} reviewDisposition must be one of ${supported.join(", ")}`,
					);
				}
				if (disposition === "needsRevision" && !step.review.needsRevision) {
					throw new KernelError(
						"INVALID_REVIEW_RESULT",
						`Review Step ${step.id} does not declare a needsRevision route`,
					);
				}
			}
		} else {
			validateResultContract(step, output.result);
			const interactionRequired =
				output.result !== undefined &&
				step.interactionOutput?.requiredWhen &&
				conditionMatches(output.result, step.interactionOutput.requiredWhen);
			if (interactionRequired && !interaction) {
				throw new KernelError(
					"INVALID_INTERACTION_REQUEST",
					`Agent Step ${step.id} must return an Interaction Request`,
				);
			}
		}
	} catch (error) {
		throw new AgentSubmissionError(errorMessage(error), {
			cause: error,
			...(error instanceof KernelError && error.details
				? { details: error.details }
				: {}),
		});
	}
	return output;
}

function validateAgentArtifacts(
	step: Extract<StageStep, { type: "agent" }>,
	output: AgentExecutionOutput,
	definition: RunDefinition,
): void {
	const failures: string[] = [];
	for (const [slot, value] of Object.entries(output.artifacts ?? {})) {
		const artifactRef = definition.stage.definition.outputs[slot]?.artifactRef;
		const artifact = artifactRef
			? definition.artifacts[artifactRef]?.definition
			: undefined;
		if (!artifact) {
			throw new KernelError(
				"RUN_DEFINITION_MISMATCH",
				`Agent Step ${step.id} Artifact output ${slot} has no schema`,
			);
		}
		const validation = validateArtifactInstance(artifact, value);
		if (!validation.valid) {
			failures.push(
				...validation.errors.map(
					(error) => `artifacts.${slot}${error.slice(1)}`,
				),
			);
		}
	}
	if (failures.length > 0) {
		throw new AgentSubmissionError(
			`Agent Step ${step.id} Artifact validation failed: ${failures.join("; ")}`,
		);
	}
}

function agentWorkRequest(
	run: RunRecord,
	definition: RunDefinition,
	step: Extract<StageStep, { type: "agent" }>,
	submissionErrors: string[] = [],
): AgentWorkRequest {
	const agent = definition.agents[step.agentRef]?.definition;
	if (!agent) {
		throw new KernelError(
			"RUN_DEFINITION_MISMATCH",
			`Agent definition ${step.agentRef} is unavailable`,
		);
	}
	const artifactSchemas = Object.fromEntries(
		Object.entries(definition.stage.definition.outputs).map(
			([slot, { artifactRef }]) => {
				const artifact = definition.artifacts[artifactRef]?.definition;
				if (!artifact) {
					throw new KernelError(
						"RUN_DEFINITION_MISMATCH",
						`Output Artifact ${artifactRef} is unavailable`,
					);
				}
				return [slot, artifact];
			},
		),
	);
	const gateFeedback = Object.fromEntries(
		step.artifactOutputs.flatMap((slot) => {
			const gateResult = run.gateResults[slot];
			return gateResult?.verified === false ? [[slot, gateResult]] : [];
		}),
	);
	return {
		schemaVersion: "intent-loom.agent-work/v2",
		id: `${run.id}:${step.id}`,
		stepId: step.id,
		agentRef: step.agentRef,
		...(step.description ? { description: step.description } : {}),
		instructions: agent.instructions,
		skills: Object.fromEntries(
			agent.skills.map((skillId) => {
				const skill = definition.skills[skillId]?.definition;
				if (!skill) {
					throw new KernelError(
						"RUN_DEFINITION_MISMATCH",
						`Skill definition ${skillId} is unavailable`,
					);
				}
				return [skillId, skill.instructions];
			}),
		),
		input: structuredClone(run.input),
		ownedBase: structuredClone(definition.baseSnapshots.owned),
		referenceBases: structuredClone(definition.baseSnapshots.dependencies),
		drafts: structuredClone(run.drafts),
		artifactSchemas: structuredClone(artifactSchemas),
		gates: Object.fromEntries(
			Object.entries(definition.gates).map(([gateRef, gate]) => [
				gateRef,
				structuredClone(gate.definition),
			]),
		),
		confirmations: structuredClone(run.confirmations),
		...(run.stageHandoff
			? { stageHandoff: structuredClone(run.stageHandoff) }
			: {}),
		...(Object.keys(gateFeedback).length > 0
			? { gateFeedback: structuredClone(gateFeedback) }
			: {}),
		...(submissionErrors.length > 0
			? { submissionErrors: [...submissionErrors] }
			: {}),
		submissionContract: {
			schemaVersion: "intent-loom.agent-output/v1",
			artifacts: Object.fromEntries(
				step.artifactOutputs.map((slot) => {
					const artifact = artifactSchemas[slot];
					if (!artifact?.instanceSchema) {
						throw new KernelError(
							"RUN_DEFINITION_MISMATCH",
							`Artifact output ${slot} has no instance schema`,
						);
					}
					return [
						slot,
						{
							required: true as const,
							instanceSchema: structuredClone(artifact.instanceSchema),
							...(artifact.instanceExample
								? {
										instanceExample: structuredClone(artifact.instanceExample),
									}
								: {}),
						},
					];
				}),
			),
			...(step.result ? { result: structuredClone(step.result) } : {}),
			...(step.interactionOutput
				? {
						interaction: {
							...(step.interactionOutput.requiredWhen
								? {
										requiredWhen: step.interactionOutput.requiredWhen,
									}
								: {}),
							requestSchema: structuredClone(interactionRequestJsonSchema),
							requestExample: structuredClone(interactionRequestExample),
						},
					}
				: {}),
			...(step.clarificationOutput
				? {
						clarificationRequest: {
							requestSchema: structuredClone(interactionRequestJsonSchema),
							requestExample: structuredClone(interactionRequestExample),
						},
					}
				: {}),
			...(step.conflictOutput
				? {
						conflictReport: {
							reportSchema: structuredClone(conflictReportJsonSchema),
							reportExample: structuredClone(conflictReportExample),
						},
					}
				: {}),
		},
	};
}

function validateInteractionResponse(
	request: InteractionRequest,
	value: unknown,
): InteractionResponse {
	let response: InteractionResponse;
	try {
		response = parseInteractionResponse(value);
	} catch (error) {
		const contractFailure = contractError("response", error);
		throw new KernelError(
			"INVALID_INTERACTION_RESPONSE",
			contractFailure.message,
			{ cause: error, details: contractFailure.details },
		);
	}
	if (response.requestId !== request.id) {
		throw interactionResponseError(
			"requestId",
			`Interaction response must contain requestId ${request.id} and answers`,
		);
	}
	const questionIds = new Set(request.questions.map(({ id }) => id));
	for (const answerId of Object.keys(response.answers)) {
		if (!questionIds.has(answerId)) {
			throw interactionResponseError(
				`answers.${answerId}`,
				`Interaction response contains an answer for unknown question ${answerId}`,
			);
		}
	}
	for (const question of request.questions) {
		const answer = response.answers[question.id];
		const requiredAnswerMissing =
			answer === undefined ||
			(typeof answer === "string" && answer.trim() === "") ||
			(question.kind === "multi-select" &&
				Array.isArray(answer) &&
				answer.length === 0);
		if (question.required && requiredAnswerMissing) {
			throw interactionResponseError(
				`answers.${question.id}`,
				`Interaction response is missing required answer ${question.id}`,
			);
		}
		if (answer === undefined) continue;
		if (question.kind === "text" && typeof answer !== "string") {
			throw interactionResponseError(
				`answers.${question.id}`,
				`Interaction response ${question.id} must be a string`,
			);
		}
		if (question.kind === "confirm" && typeof answer !== "boolean") {
			throw interactionResponseError(
				`answers.${question.id}`,
				`Interaction response ${question.id} must be boolean`,
			);
		}
		if (question.kind === "single-select" && typeof answer !== "string") {
			throw interactionResponseError(
				`answers.${question.id}`,
				`Interaction response ${question.id} must be a string`,
			);
		}
		if (
			question.kind === "single-select" &&
			!question.options?.some(({ value }) => value === answer)
		) {
			throw interactionResponseError(
				`answers.${question.id}`,
				`Interaction response ${question.id} is not a declared option`,
			);
		}
		if (question.kind === "multi-select" && !Array.isArray(answer)) {
			throw interactionResponseError(
				`answers.${question.id}`,
				`Interaction response ${question.id} must be an array`,
			);
		}
		const selections = Array.isArray(answer) ? answer : undefined;
		if (
			question.kind === "multi-select" &&
			(!selections?.every((item) => typeof item === "string") ||
				new Set(selections).size !== selections.length ||
				!selections.every((item) =>
					question.options?.some(({ value }) => value === item),
				))
		) {
			throw interactionResponseError(
				`answers.${question.id}`,
				`Interaction response ${question.id} contains an undeclared option`,
			);
		}
	}
	return {
		schemaVersion: response.schemaVersion,
		requestId: request.id,
		answers: structuredClone(response.answers),
	};
}

function latestSuccessfulResult(
	run: RunRecord,
	stepId: string,
): JsonObject | undefined {
	for (let index = run.stepResults.length - 1; index >= 0; index -= 1) {
		const result = run.stepResults[index];
		if (
			result?.stepId === stepId &&
			result.status === "succeeded" &&
			result.output
		) {
			return result.output;
		}
	}
	return undefined;
}

function conditionMatches(output: JsonObject, expression: string): boolean {
	const condition = parseCondition(expression);
	let value: unknown = output;
	for (const segment of condition.path) {
		if (!isObject(value) || !(segment in value)) {
			throw new KernelError(
				"CONDITION_INPUT_UNAVAILABLE",
				`Condition ${expression} cannot read ${condition.path.join(".")}`,
			);
		}
		value = value[segment];
	}
	return value === condition.expected;
}

export interface RunnerOptions {
	maxSteps?: number;
	/** Fails a Run after this many identical rejected Draft/Gate fingerprints. */
	maxUnchangedGateRejections?: number;
}

export class StepGraphRunner {
	readonly store: RunStore;
	readonly gateRunner: GateRunner;
	readonly adapters: KernelAdapters;
	readonly baseMergeContracts: ReadonlyMap<string, BaseMergeContract>;

	constructor(
		store: RunStore,
		gateRunner: GateRunner,
		adapters: KernelAdapters,
		baseMergeContracts: ReadonlyMap<string, BaseMergeContract>,
	) {
		this.store = store;
		this.gateRunner = gateRunner;
		this.adapters = adapters;
		this.baseMergeContracts = baseMergeContracts;
	}

	async run(runId: string, options: RunnerOptions = {}): Promise<RunOutcome> {
		const maxSteps = options.maxSteps ?? 100;
		const maxUnchangedGateRejections = options.maxUnchangedGateRejections ?? 3;
		if (!Number.isSafeInteger(maxSteps) || maxSteps <= 0) {
			throw new KernelError(
				"INVALID_RUN_OPTION",
				"maxSteps must be a positive safe integer",
			);
		}
		if (
			!Number.isSafeInteger(maxUnchangedGateRejections) ||
			maxUnchangedGateRejections <= 0
		) {
			throw new KernelError(
				"INVALID_RUN_OPTION",
				"maxUnchangedGateRejections must be a positive safe integer",
			);
		}
		const [definition, run] = await Promise.all([
			this.store.loadDefinition(runId),
			this.store.loadRun(runId),
		]);
		if (run.definitionId !== definition.id) {
			throw new KernelError(
				"RUN_DEFINITION_MISMATCH",
				`Run ${runId} is not bound to its persisted Run Definition`,
			);
		}
		if (
			run.schemaVersion !== "intent-loom.run/v2" ||
			definition.schemaVersion !== "intent-loom.run-definition/v2"
		) {
			throw new KernelError(
				"INVALID_PERSISTED_STATE",
				`Run ${runId} uses an unsupported persisted protocol version`,
			);
		}
		if (run.status === "completed") {
			return {
				run,
				artifacts: await this.store.loadArtifacts(
					runId,
					Object.keys(definition.stage.definition.outputs),
				),
				...(run.updatedBase ? { baseSnapshot: run.updatedBase } : {}),
			};
		}
		if (run.status === "conflicted") return { run };
		if (run.status === "failed") return { run };
		run.revisionGuards ??= {};
		run.submissionRejections ??= [];
		run.confirmations ??= {};
		if (run.status === "waiting") {
			if (!run.pendingAgentWork && !run.pendingInteraction) {
				throw new KernelError(
					"INVALID_PERSISTED_STATE",
					"A waiting Run must contain a pending host request",
				);
			}
			run.status = "running";
			run.updatedAt = new Date().toISOString();
		}

		const byId = new Map(
			definition.stage.definition.steps.map((step) => [step.id, step]),
		);
		for (let count = 0; count < maxSteps; count += 1) {
			const step = byId.get(run.currentStep);
			if (!step) {
				throw new KernelError(
					"INVALID_PERSISTED_STATE",
					`Run points to missing Step ${run.currentStep}`,
				);
			}
			const outcome = await this.executeStep(
				run,
				definition,
				step,
				maxUnchangedGateRejections,
			);
			if (outcome === "waiting") {
				await this.store.saveRun(run);
				return { run };
			}
			if (outcome === "completed") {
				return {
					run,
					artifacts: await this.store.loadArtifacts(
						run.id,
						Object.keys(definition.stage.definition.outputs),
					),
					...(run.updatedBase ? { baseSnapshot: run.updatedBase } : {}),
				};
			}
			if (outcome === "conflicted") return { run };
			if (outcome === "failed") return { run };
			await this.store.saveRun(run);
		}
		return { run };
	}

	private async executeStep(
		run: RunRecord,
		definition: RunDefinition,
		step: StageStep,
		maxUnchangedGateRejections: number,
	): Promise<"continue" | "waiting" | "completed" | "conflicted" | "failed"> {
		const startedAt = new Date().toISOString();
		try {
			if (step.type === "agent") {
				if (step.review && run.pendingClarification?.sourceStep === step.id) {
					const clarificationOutcome = await this.resumeClarification(
						run,
						definition,
						step,
						startedAt,
					);
					return clarificationOutcome;
				}
				let rawOutput: AgentExecutionOutput;
				try {
					rawOutput = await this.adapters.agent.execute({
						step,
						run,
						definition,
					});
				} catch (error) {
					if (error instanceof AgentWorkRequiredError) {
						run.pendingAgentWork = agentWorkRequest(run, definition, step);
						run.status = "waiting";
						run.updatedAt = new Date().toISOString();
						return "waiting";
					}
					throw error;
				}
				const output = validateAgentOutput(step, rawOutput, definition);
				validateAgentArtifacts(step, output, definition);
				for (const [slot, artifact] of Object.entries(output.artifacts ?? {})) {
					run.drafts[slot] = structuredClone(artifact);
					delete run.gateResults[slot];
				}
				delete run.pendingAgentWork;
				this.recordSuccess(run, step, startedAt, {
					...(output.result ?? {}),
					...(output.interaction ? { interaction: output.interaction } : {}),
					...(output.clarificationRequest
						? { clarificationRequest: output.clarificationRequest }
						: {}),
					...(output.conflictReport
						? { conflictReport: output.conflictReport }
						: {}),
				});
				if (step.review) {
					const reviewOutcome = await this.routeReview(
						run,
						definition,
						step,
						output.result ?? {},
						output.clarificationRequest,
						output.conflictReport,
					);
					return reviewOutcome;
				}
				return await this.transition(
					run,
					definition,
					step.id,
					step.next,
					"success",
				);
			}

			if (step.type === "interaction") {
				const source = latestSuccessfulResult(run, step.requestFrom);
				if (!source || !("interaction" in source)) {
					throw new KernelError(
						"INTERACTION_REQUEST_UNAVAILABLE",
						`Interaction Step ${step.id} cannot read an interaction request from ${step.requestFrom}`,
					);
				}
				let request: InteractionRequest;
				try {
					request = parseInteractionRequest(source.interaction);
				} catch (error) {
					const contractFailure = contractError(
						`Step ${step.requestFrom} interaction Result`,
						error,
					);
					throw new KernelError(
						"INVALID_PERSISTED_STATE",
						contractFailure.message,
						{ cause: error, details: contractFailure.details },
					);
				}
				run.pendingInteraction = structuredClone(request);
				let rawOutput: unknown;
				try {
					rawOutput = await this.adapters.interaction.execute({
						step,
						run,
						definition,
						request,
					});
				} catch (error) {
					if (error instanceof InteractionRequiredError) {
						run.status = "waiting";
						run.updatedAt = new Date().toISOString();
						return "waiting";
					}
					throw error;
				}
				let response: InteractionResponse;
				let resultOutput: JsonObject | undefined;
				try {
					if (!isObject(rawOutput)) {
						throw new KernelError(
							"INVALID_STEP_RESULT",
							`Interaction Step ${step.id} must return an object`,
						);
					}
					assertAllowedKeys(
						rawOutput,
						["response", "result"],
						`Interaction Step ${step.id}`,
					);
					if (!("response" in rawOutput) || rawOutput.response === undefined) {
						throw new KernelError(
							"INVALID_STEP_RESULT",
							`Interaction Step ${step.id} must return a response`,
						);
					}
					response = validateInteractionResponse(request, rawOutput.response);
					resultOutput =
						rawOutput.result === undefined
							? undefined
							: isObject(rawOutput.result)
								? rawOutput.result
								: undefined;
					if (rawOutput.result !== undefined && !resultOutput) {
						throw new KernelError(
							"INVALID_STEP_RESULT",
							`Interaction Step ${step.id} result must be an object`,
						);
					}
					validateResultContract(step, resultOutput);
				} catch (error) {
					throw new InteractionSubmissionError(errorMessage(error), {
						cause: error,
						...(error instanceof KernelError && error.details
							? { details: error.details }
							: {}),
					});
				}
				Object.assign(
					run.confirmations,
					confirmationsFromResponse(
						request,
						response,
						new Date().toISOString(),
					),
				);
				delete run.pendingInteraction;
				this.recordSuccess(run, step, startedAt, {
					response,
					...(resultOutput ?? {}),
				});
				return await this.transition(
					run,
					definition,
					step.id,
					step.next,
					"success",
				);
			}

			const gate = definition.gates[step.gateRef];
			if (!gate) {
				throw new KernelError(
					"RUN_DEFINITION_MISMATCH",
					`Gate definition ${step.gateRef} is unavailable`,
				);
			}
			const outputSlot = gate.definition.appliesTo.output;
			const draft = run.drafts[outputSlot];
			if (!draft) {
				throw new KernelError(
					"DRAFT_UNAVAILABLE",
					`Gate Step ${step.id} requires Draft output ${outputSlot}`,
				);
			}
			const artifactRef =
				definition.stage.definition.outputs[outputSlot]?.artifactRef;
			const outputArtifact = artifactRef
				? definition.artifacts[artifactRef]
				: undefined;
			if (!outputArtifact) {
				throw new KernelError(
					"RUN_DEFINITION_MISMATCH",
					"Gate output Artifact schema is unavailable",
				);
			}
			const gateResult = await this.gateRunner.evaluate(
				gate.definition,
				draft,
				outputArtifact.definition,
				runSources(run),
			);
			validateResultContract(step, gateResult as unknown as JsonObject);
			run.gateResults[outputSlot] = structuredClone(gateResult);
			this.recordSuccess(
				run,
				step,
				startedAt,
				gateResult as unknown as JsonObject,
			);
			if (gateResult.verified) {
				delete run.revisionGuards[outputSlot];
			} else {
				const now = new Date().toISOString();
				const fingerprint = sha256(stableJson({ draft, gateResult }));
				const previous = run.revisionGuards[outputSlot];
				run.revisionGuards[outputSlot] =
					previous?.fingerprint === fingerprint
						? {
								...previous,
								unchangedRejections: previous.unchangedRejections + 1,
								lastRejectedAt: now,
							}
						: {
								fingerprint,
								unchangedRejections: 1,
								firstRejectedAt: now,
								lastRejectedAt: now,
							};
				const unchangedRejections =
					run.revisionGuards[outputSlot].unchangedRejections;
				if (unchangedRejections >= maxUnchangedGateRejections) {
					return this.fail(
						run,
						step.id,
						`Draft output ${outputSlot} was rejected ${unchangedRejections} times without a change to the Draft or Gate result`,
						"NON_CONVERGING_REVISION",
					);
				}
			}
			return await this.transition(
				run,
				definition,
				step.id,
				gateResult.verified ? step.next : definition.stage.definition.startStep,
				"success",
			);
		} catch (error) {
			if (
				error instanceof AgentSubmissionError ||
				error instanceof InteractionSubmissionError
			) {
				run.submissionRejections.push({
					sequence: run.submissionRejections.length + 1,
					stepId: step.id,
					submissionType:
						error instanceof AgentSubmissionError ? "agent" : "interaction",
					error: errorDetails(error),
					at: new Date().toISOString(),
				});
				if (error instanceof AgentSubmissionError && step.type === "agent") {
					run.pendingAgentWork = agentWorkRequest(run, definition, step, [
						error.message,
					]);
				}
				run.status = "waiting";
				run.updatedAt = new Date().toISOString();
				await this.store.saveRun(run);
				throw error;
			}
			const details = errorDetails(error);
			const latestResult = run.stepResults.at(-1);
			if (
				latestResult?.stepId !== step.id ||
				latestResult.status !== "succeeded"
			) {
				this.recordFailure(run, step, startedAt, details);
			}
			return this.fail(run, step.id, details.message, details.code);
		}
	}

	private recordSuccess(
		run: RunRecord,
		step: StageStep,
		startedAt: string,
		output?: JsonObject,
	): void {
		run.stepResults.push({
			sequence: run.stepResults.length + 1,
			stepId: step.id,
			stepType: step.type,
			status: "succeeded",
			...(output ? { output: structuredClone(output) } : {}),
			startedAt,
			finishedAt: new Date().toISOString(),
		});
	}

	private recordFailure(
		run: RunRecord,
		step: StageStep,
		startedAt: string,
		error: NonNullable<StepExecutionResult["error"]>,
	): void {
		run.stepResults.push({
			sequence: run.stepResults.length + 1,
			stepId: step.id,
			stepType: step.type,
			status: "failed",
			error,
			startedAt,
			finishedAt: new Date().toISOString(),
		});
	}

	private async transition(
		run: RunRecord,
		definition: RunDefinition,
		from: string,
		target: string,
		reason: "success",
		failureReason?: string,
	): Promise<"continue" | "completed" | "failed"> {
		if (target === "failed") {
			return this.fail(run, from, failureReason ?? `Step ${from} failed`);
		}
		if (target === "complete") {
			const outputSlots = Object.keys(definition.stage.definition.outputs);
			const missingDraft = outputSlots.find((slot) => !run.drafts[slot]);
			const unverifiedOutput = outputSlots.find(
				(slot) => !run.gateResults[slot]?.verified,
			);
			if (missingDraft || unverifiedOutput) {
				return this.fail(
					run,
					from,
					missingDraft
						? `Stage cannot complete without Draft output ${missingDraft}`
						: `Stage cannot complete without a verified Gate Result for output ${unverifiedOutput}`,
				);
			}
			const mergeContract = validateBaseMergeContractSnapshot(
				this.baseMergeContracts,
				definition.baseMergeContract,
			);
			const mergeArtifacts: BaseMergeArtifact[] = outputSlots.map((output) => {
				const value = run.drafts[output] as JsonObject;
				return {
					id: `${run.id}/${output}@1`,
					output,
					artifactRef:
						definition.stage.definition.outputs[output]?.artifactRef ?? "",
					value: structuredClone(value),
					contentDigest: sha256(stableJson(value)),
				};
			});
			const baseDocument = await mergeContract.merge({
				baseRef: definition.stage.definition.base.ref,
				ownerStageRef: definition.stage.ref,
				current: structuredClone(definition.baseSnapshots.owned),
				artifacts: mergeArtifacts,
				runId: run.id,
				intent: structuredClone(run.input),
			});
			const publication = await this.store.publishCompletion(run, definition, {
				artifacts: run.drafts,
				artifactRefs: Object.fromEntries(
					Object.entries(definition.stage.definition.outputs).map(
						([output, { artifactRef }]) => [output, artifactRef],
					),
				),
				gateResults: run.gateResults,
				baseDocument,
				mergeContract: definition.baseMergeContract,
			});
			run.transitions.push({
				sequence: run.transitions.length + 1,
				from,
				to: target,
				reason: "complete",
				at: publication.manifest.publishedAt,
			});
			run.currentStep = "complete";
			run.status = "completed";
			run.artifactPaths = publication.artifactPaths;
			run.updatedBase = publication.baseSnapshot;
			run.completionManifest = publication.manifest;
			delete run.pendingAgentWork;
			delete run.pendingInteraction;
			delete run.pendingClarification;
			run.updatedAt = new Date().toISOString();
			await this.store.saveRun(run);
			await this.recordEvent(run, "stage-published", from, {
				manifestId: publication.manifest.id,
			});
			return "completed";
		}
		if (!definition.stage.definition.steps.some(({ id }) => id === target)) {
			return this.fail(run, from, `Transition target ${target} is missing`);
		}
		run.transitions.push({
			sequence: run.transitions.length + 1,
			from,
			to: target,
			reason,
			at: new Date().toISOString(),
		});
		run.currentStep = target;
		run.status = "running";
		run.updatedAt = new Date().toISOString();
		await this.recordEvent(run, "step-transitioned", from, { target });
		return "continue";
	}

	private async recordEvent(
		run: RunRecord,
		type: import("../core/types.ts").RunEvent["type"],
		stepId?: string,
		details?: JsonObject,
	): Promise<void> {
		try {
			const events = await this.store.loadRunEvents(run.id);
			await this.store.appendRunEvent(run.id, {
				schemaVersion: "intent-loom.run-event/v1",
				sequence: events.length + 1,
				type,
				at: new Date().toISOString(),
				stageRef: run.stageRef,
				...(stepId ? { stepId } : {}),
				...(details ? { details } : {}),
			});
		} catch {
			// Run state, Completion Manifest, and Conflict Report are authoritative.
			// Ancillary event logging must never rewrite a committed terminal outcome.
		}
	}

	private async routeReview(
		run: RunRecord,
		definition: RunDefinition,
		step: Extract<StageStep, { type: "agent" }>,
		result: JsonObject,
		clarificationRequest: InteractionRequest | undefined,
		conflictReport: ConflictReport | undefined,
	): Promise<"continue" | "waiting" | "completed" | "conflicted" | "failed"> {
		const routes = step.review as NonNullable<typeof step.review>;
		if (conflictReport) {
			return this.conflict(run, step.id, conflictReport);
		}
		if (clarificationRequest && step.clarificationOutput) {
			run.pendingClarification = {
				sourceStep: step.id,
				resumeStep: step.clarificationOutput.resume,
				request: structuredClone(clarificationRequest),
			};
			run.pendingInteraction = structuredClone(clarificationRequest);
			return this.resumeClarification(
				run,
				definition,
				step,
				new Date().toISOString(),
			);
		}
		const disposition = result.reviewDisposition as ReviewDisposition;
		if (disposition === "accepted") {
			return this.transition(
				run,
				definition,
				step.id,
				routes.accepted,
				"success",
			);
		}
		if (disposition === "needsRevision" && routes.needsRevision) {
			return this.transition(
				run,
				definition,
				step.id,
				routes.needsRevision,
				"success",
			);
		}
		return this.fail(
			run,
			step.id,
			`Review Step ${step.id} returned unsupported reviewDisposition ${disposition}`,
		);
	}

	private async resumeClarification(
		run: RunRecord,
		definition: RunDefinition,
		step: Extract<StageStep, { type: "agent" }>,
		startedAt: string,
	): Promise<"continue" | "waiting" | "completed" | "failed"> {
		const pending = run.pendingClarification;
		if (!pending)
			return this.fail(run, step.id, "Clarification state is missing");
		let rawOutput: unknown;
		try {
			rawOutput = await this.adapters.interaction.execute({
				step,
				run,
				definition,
				request: pending.request,
				resumeStep: pending.resumeStep,
			});
		} catch (error) {
			if (error instanceof InteractionRequiredError) {
				run.status = "waiting";
				run.updatedAt = new Date().toISOString();
				return "waiting";
			}
			throw error;
		}
		let response: InteractionResponse;
		try {
			if (!isObject(rawOutput)) {
				throw new KernelError(
					"INVALID_STEP_RESULT",
					"Clarification must return an object containing a response",
				);
			}
			assertAllowedKeys(rawOutput, ["response"], "Clarification submission");
			if (!("response" in rawOutput) || rawOutput.response === undefined) {
				throw new KernelError(
					"INVALID_STEP_RESULT",
					"Clarification must return a response",
				);
			}
			response = validateInteractionResponse(
				pending.request,
				rawOutput.response,
			);
		} catch (error) {
			throw new InteractionSubmissionError(errorMessage(error), {
				cause: error,
				...(error instanceof KernelError && error.details
					? { details: error.details }
					: {}),
			});
		}
		Object.assign(
			run.confirmations,
			confirmationsFromResponse(
				pending.request,
				response,
				new Date().toISOString(),
			),
		);
		this.recordSuccess(run, step, startedAt, { clarification: response });
		delete run.pendingClarification;
		delete run.pendingInteraction;
		return this.transition(
			run,
			definition,
			step.id,
			pending.resumeStep,
			"success",
		);
	}

	private async conflict(
		run: RunRecord,
		from: string,
		report: ConflictReport,
	): Promise<"conflicted"> {
		run.transitions.push({
			sequence: run.transitions.length + 1,
			from,
			to: "conflict",
			reason: "conflict",
			at: new Date().toISOString(),
		});
		run.currentStep = "conflict";
		run.status = "conflicted";
		run.conflictReport = structuredClone(report);
		run.conflictReportPath = await this.store.saveConflictReport(
			run.id,
			report,
		);
		delete run.pendingAgentWork;
		delete run.pendingInteraction;
		delete run.pendingClarification;
		run.updatedAt = new Date().toISOString();
		await this.store.saveRun(run);
		await this.recordEvent(run, "run-conflicted", from, {
			reportId: report.id,
		});
		return "conflicted";
	}

	private async fail(
		run: RunRecord,
		from: string,
		message: string,
		code?: string,
	): Promise<"failed"> {
		run.transitions.push({
			sequence: run.transitions.length + 1,
			from,
			to: "failed",
			reason: "failed",
			at: new Date().toISOString(),
		});
		run.currentStep = "failed";
		run.status = "failed";
		if (code) run.failureCode = code;
		run.failureReason = message;
		delete run.pendingAgentWork;
		delete run.pendingInteraction;
		delete run.pendingClarification;
		run.updatedAt = new Date().toISOString();
		await this.store.saveRun(run);
		await this.recordEvent(run, "run-failed", from, {
			...(code ? { code } : {}),
		});
		return "failed";
	}
}

export type { GateResult };
