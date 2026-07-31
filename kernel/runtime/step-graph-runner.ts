import { validateArtifactInstance } from "../artifacts/instance-validator.ts";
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
	GateResult,
	InteractionRequest,
	InteractionResponse,
	JsonObject,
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

function errorDetails(error: unknown): { code: string; message: string } {
	return {
		code: error instanceof KernelError ? error.code : "STEP_EXECUTION_FAILED",
		message: errorMessage(error),
	};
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

function validateResultContract(
	step: StageStep,
	output: JsonObject | undefined,
): void {
	if (step.type === "decision" || !step.result) return;
	if (!output) {
		throw new KernelError(
			"INVALID_STEP_RESULT",
			`Step ${step.id} did not return its declared Result`,
		);
	}
	for (const [field, type] of Object.entries(step.result)) {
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
			(key !== "interaction" || !step.interactionOutput),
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
			interaction = interactionRequest(
				value.interaction,
				`Agent Step ${step.id} interaction`,
			);
		} catch (error) {
			throw new AgentSubmissionError(errorMessage(error), { cause: error });
		}
	}
	const output = {
		...(artifacts ? { artifacts } : {}),
		...(value.result ? { result: value.result } : {}),
		...(interaction ? { interaction } : {}),
	};
	try {
		validateResultContract(step, output.result);
		if (
			step.interactionOutput?.requiredWhen &&
			conditionMatches(
				output.result as JsonObject,
				step.interactionOutput.requiredWhen,
			) &&
			!interaction
		) {
			throw new KernelError(
				"INVALID_INTERACTION_REQUEST",
				`Agent Step ${step.id} must return an Interaction Request when ${step.interactionOutput.requiredWhen}`,
			);
		}
	} catch (error) {
		throw new AgentSubmissionError(errorMessage(error), { cause: error });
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
		drafts: structuredClone(run.drafts),
		artifactSchemas: structuredClone(artifactSchemas),
		gates: Object.fromEntries(
			Object.entries(definition.gates).map(([gateRef, gate]) => [
				gateRef,
				structuredClone(gate.definition),
			]),
		),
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
		},
	};
}

const interactionQuestionKinds = new Set([
	"text",
	"single-select",
	"multi-select",
	"confirm",
]);

function interactionRequest(value: unknown, label: string): InteractionRequest {
	if (!isObject(value)) {
		throw new KernelError(
			"INVALID_INTERACTION_REQUEST",
			`${label} must be an object`,
		);
	}
	if (typeof value.id !== "string" || value.id.trim() === "") {
		throw new KernelError(
			"INVALID_INTERACTION_REQUEST",
			`${label}.id must be a non-empty string`,
		);
	}
	if (
		value.title !== undefined &&
		(typeof value.title !== "string" || value.title.trim() === "")
	) {
		throw new KernelError(
			"INVALID_INTERACTION_REQUEST",
			`${label}.title must be a non-empty string when declared`,
		);
	}
	if (!Array.isArray(value.questions) || value.questions.length === 0) {
		throw new KernelError(
			"INVALID_INTERACTION_REQUEST",
			`${label}.questions must be a non-empty array`,
		);
	}
	const questionIds = new Set<string>();
	const questions = value.questions.map((question, index) => {
		if (!isObject(question)) {
			throw new KernelError(
				"INVALID_INTERACTION_REQUEST",
				`${label}.questions[${index}] must be an object`,
			);
		}
		if (typeof question.id !== "string" || question.id.trim() === "") {
			throw new KernelError(
				"INVALID_INTERACTION_REQUEST",
				`${label}.questions[${index}].id must be a non-empty string`,
			);
		}
		if (questionIds.has(question.id)) {
			throw new KernelError(
				"INVALID_INTERACTION_REQUEST",
				`${label} contains duplicate question ${question.id}`,
			);
		}
		questionIds.add(question.id);
		if (typeof question.prompt !== "string" || question.prompt.trim() === "") {
			throw new KernelError(
				"INVALID_INTERACTION_REQUEST",
				`${label}.questions[${index}].prompt must be a non-empty string`,
			);
		}
		if (
			typeof question.kind !== "string" ||
			!interactionQuestionKinds.has(question.kind)
		) {
			throw new KernelError(
				"INVALID_INTERACTION_REQUEST",
				`${label}.questions[${index}].kind is unsupported`,
			);
		}
		const choiceQuestion =
			question.kind === "single-select" || question.kind === "multi-select";
		if (
			choiceQuestion &&
			(!Array.isArray(question.options) || question.options.length === 0)
		) {
			throw new KernelError(
				"INVALID_INTERACTION_REQUEST",
				`${label}.questions[${index}] requires options`,
			);
		}
		if (question.options !== undefined && !Array.isArray(question.options)) {
			throw new KernelError(
				"INVALID_INTERACTION_REQUEST",
				`${label}.questions[${index}].options must be an array`,
			);
		}
		const optionValues = new Set<string>();
		const options = question.options?.map((option, optionIndex) => {
			if (
				!isObject(option) ||
				typeof option.label !== "string" ||
				option.label.trim() === "" ||
				typeof option.value !== "string" ||
				option.value.trim() === ""
			) {
				throw new KernelError(
					"INVALID_INTERACTION_REQUEST",
					`${label}.questions[${index}].options[${optionIndex}] is invalid`,
				);
			}
			if (optionValues.has(option.value)) {
				throw new KernelError(
					"INVALID_INTERACTION_REQUEST",
					`${label}.questions[${index}] contains duplicate option ${option.value}`,
				);
			}
			optionValues.add(option.value);
			return { label: option.label, value: option.value };
		});
		return {
			id: question.id,
			prompt: question.prompt,
			kind: question.kind as InteractionRequest["questions"][number]["kind"],
			...(options ? { options } : {}),
			...(typeof question.required === "boolean"
				? { required: question.required }
				: {}),
		};
	});
	return {
		id: value.id,
		...(typeof value.title === "string" ? { title: value.title } : {}),
		questions: questions as unknown as InteractionRequest["questions"],
	};
}

function validateInteractionResponse(
	request: InteractionRequest,
	value: unknown,
): InteractionResponse {
	if (
		!isObject(value) ||
		value.requestId !== request.id ||
		!isObject(value.answers)
	) {
		throw new KernelError(
			"INVALID_INTERACTION_RESPONSE",
			`Interaction response must contain requestId ${request.id} and answers`,
		);
	}
	for (const question of request.questions) {
		const answer = value.answers[question.id];
		if (question.required && (answer === undefined || answer === "")) {
			throw new KernelError(
				"INVALID_INTERACTION_RESPONSE",
				`Interaction response is missing required answer ${question.id}`,
			);
		}
		if (answer === undefined) continue;
		if (question.kind === "confirm" && typeof answer !== "boolean") {
			throw new KernelError(
				"INVALID_INTERACTION_RESPONSE",
				`Interaction response ${question.id} must be boolean`,
			);
		}
		if (question.kind === "single-select" && typeof answer !== "string") {
			throw new KernelError(
				"INVALID_INTERACTION_RESPONSE",
				`Interaction response ${question.id} must be a string`,
			);
		}
		if (
			question.kind === "single-select" &&
			!question.options?.some(({ value }) => value === answer)
		) {
			throw new KernelError(
				"INVALID_INTERACTION_RESPONSE",
				`Interaction response ${question.id} is not a declared option`,
			);
		}
		if (question.kind === "multi-select" && !Array.isArray(answer)) {
			throw new KernelError(
				"INVALID_INTERACTION_RESPONSE",
				`Interaction response ${question.id} must be an array`,
			);
		}
		const selections = Array.isArray(answer) ? answer : undefined;
		if (
			question.kind === "multi-select" &&
			(!selections?.every((item) => typeof item === "string") ||
				!selections.every((item) =>
					question.options?.some(({ value }) => value === item),
				))
		) {
			throw new KernelError(
				"INVALID_INTERACTION_RESPONSE",
				`Interaction response ${question.id} contains an undeclared option`,
			);
		}
	}
	return {
		requestId: request.id,
		answers: structuredClone(value.answers) as Record<string, unknown>,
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
				"DECISION_RESULT_UNAVAILABLE",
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

	constructor(
		store: RunStore,
		gateRunner: GateRunner,
		adapters: KernelAdapters,
	) {
		this.store = store;
		this.gateRunner = gateRunner;
		this.adapters = adapters;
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
			};
		}
		if (run.status === "failed") return { run };
		run.revisionGuards ??= {};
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
				};
			}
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
	): Promise<"continue" | "waiting" | "completed" | "failed"> {
		const startedAt = new Date().toISOString();
		try {
			if (step.type === "decision") {
				const source = latestSuccessfulResult(run, step.sourceStep);
				if (!source) {
					throw new KernelError(
						"DECISION_RESULT_UNAVAILABLE",
						`Decision Step ${step.id} cannot read ${step.sourceStep}`,
					);
				}
				let target = step.default;
				let reason: "decision-case" | "decision-default" = "decision-default";
				for (const decisionCase of step.cases) {
					if (conditionMatches(source, decisionCase.when)) {
						target = decisionCase.next;
						reason = "decision-case";
						break;
					}
				}
				this.recordSuccess(run, step, startedAt, {
					sourceStep: step.sourceStep,
					target,
				});
				return this.transition(run, definition, step.id, target, reason);
			}

			if (step.type === "agent") {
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
				const output = validateAgentOutput(step, rawOutput);
				validateAgentArtifacts(step, output, definition);
				for (const [slot, artifact] of Object.entries(output.artifacts ?? {})) {
					run.drafts[slot] = structuredClone(artifact);
					delete run.gateResults[slot];
				}
				delete run.pendingAgentWork;
				this.recordSuccess(run, step, startedAt, {
					...(output.result ?? {}),
					...(output.interaction ? { interaction: output.interaction } : {}),
				});
				return this.transition(run, definition, step.id, step.next, "success");
			}

			if (step.type === "interaction") {
				const source = latestSuccessfulResult(run, step.requestFrom);
				if (!source || !("interaction" in source)) {
					throw new KernelError(
						"INTERACTION_REQUEST_UNAVAILABLE",
						`Interaction Step ${step.id} cannot read an interaction request from ${step.requestFrom}`,
					);
				}
				const request = interactionRequest(
					source.interaction,
					`Step ${step.requestFrom} interaction Result`,
				);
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
				let response: InteractionResponse;
				try {
					response = validateInteractionResponse(request, rawOutput.response);
				} catch (error) {
					throw new InteractionSubmissionError(errorMessage(error), {
						cause: error,
					});
				}
				const resultOutput =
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
				delete run.pendingInteraction;
				this.recordSuccess(run, step, startedAt, {
					response,
					...(resultOutput ?? {}),
				});
				return this.transition(run, definition, step.id, step.next, "success");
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
			return this.transition(run, definition, step.id, step.next, "success");
		} catch (error) {
			if (
				error instanceof AgentSubmissionError ||
				error instanceof InteractionSubmissionError
			) {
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
			this.recordFailure(run, step, startedAt, details);
			if (step.type === "decision") {
				return this.fail(run, step.id, details.message);
			}
			return this.transition(
				run,
				definition,
				step.id,
				step.onFailure,
				"failure",
				details.message,
			);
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
		reason: "success" | "failure" | "decision-case" | "decision-default",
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
			run.transitions.push({
				sequence: run.transitions.length + 1,
				from,
				to: target,
				reason: "complete",
				at: new Date().toISOString(),
			});
			const paths = await this.store.saveArtifacts(run.id, run.drafts);
			run.currentStep = "complete";
			run.status = "completed";
			run.artifactPaths = paths;
			delete run.pendingAgentWork;
			delete run.pendingInteraction;
			run.updatedAt = new Date().toISOString();
			await this.store.saveRun(run);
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
		return "continue";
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
		run.updatedAt = new Date().toISOString();
		await this.store.saveRun(run);
		return "failed";
	}
}

export type { GateResult };
