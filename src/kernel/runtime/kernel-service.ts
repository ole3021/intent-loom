import {
	type AttemptRecord,
	cloneJson,
	type DefinitionResolver,
	type ExecutorContext,
	type ExecutorRegistry,
	type ExecutorSignal,
	type FixedRunDefinition,
	type FixedStageDefinition,
	type HookRegistry,
	type IdempotencyReceipt,
	type JsonObject,
	type JsonValue,
	KernelError,
	type Pending,
	type RunEvent,
	type RunProjection,
	type RunStore,
	type RunView,
	type StepDeclaration,
	sha256,
} from "#kernel/api";
import { validateContract } from "./contracts.ts";
import { mapReferences } from "./references.ts";
import { RuntimeHookRegistry } from "./registries.ts";

interface OperationBuffer {
	events: RunEvent[];
	attempts: AttemptRecord[];
}

function now(): string {
	return new Date().toISOString();
}

function view(run: RunProjection): RunView {
	return {
		id: run.id,
		runVersion: run.runVersion,
		definitionDigest: run.definitionDigest,
		status: run.status,
		stageIndex: run.stageIndex,
		stageId: run.stageId,
		stepId: run.stepId,
		pending: run.pending
			? (cloneJson(run.pending as unknown as JsonValue) as Pending)
			: undefined,
		workflowOutput: run.workflowOutput
			? cloneJson(run.workflowOutput)
			: undefined,
		error: run.error ? structuredClone(run.error) : undefined,
	};
}

function asJson(value: unknown): JsonValue {
	return JSON.parse(JSON.stringify(value)) as JsonValue;
}

export class KernelService {
	constructor(
		private readonly definitions: DefinitionResolver,
		private readonly store: RunStore,
		private readonly executors: ExecutorRegistry,
		private readonly hooks: HookRegistry = new RuntimeHookRegistry(),
	) {}

	async start(
		workflowRef: string,
		input: JsonValue,
		idempotencyKey: string,
		metadata: JsonObject = {},
	): Promise<RunView> {
		return this.store.withLock(`start:${idempotencyKey}`, () =>
			this.startLocked(workflowRef, input, idempotencyKey, metadata),
		);
	}

	private async startLocked(
		workflowRef: string,
		input: JsonValue,
		idempotencyKey: string,
		metadata: JsonObject,
	): Promise<RunView> {
		const requestDigest = sha256(asJson({ workflowRef, input, metadata }));
		const replay = await this.store.getReceipt("start", idempotencyKey);
		if (replay) return this.replay(replay, requestDigest);

		const definition = await this.definitions.resolve(workflowRef);
		validateContract(
			definition.workflowContracts[definition.workflow.input.contract]
				?.schema ?? {},
			input,
			"workflow.input",
		);
		await this.store.putDefinition(definition);
		const first = definition.stages[0];
		if (!first) throw new KernelError("WORKFLOW_EMPTY", workflowRef);
		const timestamp = now();
		const run: RunProjection = {
			schemaVersion: "kernel.run/v1",
			id: crypto.randomUUID(),
			runVersion: 1,
			definitionId: definition.id,
			definitionDigest: definition.digest,
			status: "running",
			stageIndex: 0,
			stageId: first.workflowStageId,
			stepId: first.declaration.entry,
			transitionCount: 0,
			workflowInput: cloneJson(input),
			stageInputs: {},
			latestStepResults: {},
			stageOutputs: {},
			metadata: cloneJson(metadata),
			eventSequence: 0,
			attemptSequence: 0,
			createdAt: timestamp,
			updatedAt: timestamp,
		};
		const initial: OperationBuffer = { events: [], attempts: [] };
		this.emit(run, initial, "run.started");
		await this.enterStage(definition, run, initial);
		await this.store.createRun({ run, ...initial });

		const buffer: OperationBuffer = { events: [], attempts: [] };
		await this.advance(definition, run, buffer);
		await this.observe(definition, run, buffer.events);
		await this.store.commitRun({ run, ...buffer, expectedRunVersion: 1 });
		const response = view(run);
		await this.store.putReceipt("start", idempotencyKey, {
			requestDigest,
			runId: run.id,
			response,
		});
		return response;
	}

	async submit(
		runId: string,
		pendingId: string,
		input: JsonValue,
		expectedRunVersion: number,
		idempotencyKey: string,
	): Promise<RunView> {
		return this.store.withLock(`run:${runId}`, () =>
			this.submitLocked(
				runId,
				pendingId,
				input,
				expectedRunVersion,
				idempotencyKey,
			),
		);
	}

	private async submitLocked(
		runId: string,
		pendingId: string,
		input: JsonValue,
		expectedRunVersion: number,
		idempotencyKey: string,
	): Promise<RunView> {
		const requestDigest = sha256(
			asJson({ runId, pendingId, input, expectedRunVersion }),
		);
		const scope = `run:${runId}`;
		const replay = await this.store.getReceipt(scope, idempotencyKey);
		if (replay) return this.replay(replay, requestDigest);
		const run = await this.store.loadRun(runId);
		if (run.runVersion !== expectedRunVersion) {
			throw new KernelError(
				"STALE_RUN_VERSION",
				`Expected ${expectedRunVersion}; current ${run.runVersion}.`,
			);
		}
		if (run.status !== "waiting" || run.pending?.id !== pendingId) {
			throw new KernelError("PENDING_MISMATCH", pendingId);
		}
		validateContract(
			run.pending.inputSchema,
			input,
			`pending.${run.pending.kind}`,
		);
		const definition = await this.store.loadDefinition(run.definitionDigest);
		const persistedRunVersion = run.runVersion;
		const buffer: OperationBuffer = { events: [], attempts: [] };
		const pending = run.pending;
		try {
			run.pending = undefined;
			run.status = "running";
			if (pending.kind === "executor") {
				const { stage, step } = this.position(definition, run);
				const binding = stage.executors[step.id];
				if (!binding)
					throw new KernelError("EXECUTOR_BINDING_MISSING", step.id);
				const executor = this.executors.get(binding.id, binding.version);
				if (!executor?.resume) {
					throw new KernelError(
						"EXTENSION_VERSION_UNAVAILABLE",
						`${binding.id}@${binding.version}`,
					);
				}
				const context = await this.executorContext(
					definition,
					stage,
					step,
					run,
				);
				const startedAt = now();
				const signal = await executor.resume(
					context,
					pending.resumeToken,
					input,
				);
				await this.applySignal(definition, stage, step, run, buffer, signal);
				this.attempt(
					run,
					buffer,
					stage.workflowStageId,
					step.id,
					binding.id,
					binding.version,
					startedAt,
					signal,
				);
			} else {
				run.currentTransition = {
					fromStep: pending.stepId,
					state: pending.state,
					output: pending.output,
					input: cloneJson(input),
				};
				const { stage } = this.position(definition, run);
				const sourceStep = this.step(stage, pending.stepId);
				await this.route(
					definition,
					stage,
					sourceStep,
					run,
					buffer,
					pending.state,
				);
			}
			await this.advance(definition, run, buffer);
		} catch (error) {
			this.fail(run, buffer, error);
		}
		run.runVersion += 1;
		run.updatedAt = now();
		await this.observe(definition, run, buffer.events);
		await this.store.commitRun({
			run,
			...buffer,
			expectedRunVersion: persistedRunVersion,
		});
		const response = view(run);
		await this.store.putReceipt(scope, idempotencyKey, {
			requestDigest,
			runId,
			response,
		});
		return response;
	}

	async get(runId: string): Promise<RunView> {
		return view(await this.store.loadRun(runId));
	}

	async cancel(
		runId: string,
		expectedRunVersion: number,
		idempotencyKey: string,
	): Promise<RunView> {
		return this.store.withLock(`run:${runId}`, () =>
			this.cancelLocked(runId, expectedRunVersion, idempotencyKey),
		);
	}

	private async cancelLocked(
		runId: string,
		expectedRunVersion: number,
		idempotencyKey: string,
	): Promise<RunView> {
		const requestDigest = sha256(
			asJson({ runId, expectedRunVersion, operation: "cancel" }),
		);
		const scope = `run:${runId}`;
		const replay = await this.store.getReceipt(scope, idempotencyKey);
		if (replay) return this.replay(replay, requestDigest);
		const run = await this.store.loadRun(runId);
		if (run.runVersion !== expectedRunVersion)
			throw new KernelError("STALE_RUN_VERSION", runId);
		if (["completed", "failed", "cancelled"].includes(run.status)) {
			throw new KernelError("RUN_TERMINAL", run.status);
		}
		const definition = await this.store.loadDefinition(run.definitionDigest);
		const persistedRunVersion = run.runVersion;
		if (run.pending?.kind === "executor") {
			const { stage, step } = this.position(definition, run);
			const binding = stage.executors[step.id];
			const executor = binding
				? this.executors.get(binding.id, binding.version)
				: undefined;
			if (executor?.cancel && binding) {
				await executor.cancel(
					await this.executorContext(definition, stage, step, run),
					run.pending.resumeToken,
				);
			}
		}
		const buffer: OperationBuffer = { events: [], attempts: [] };
		run.status = "cancelled";
		run.pending = undefined;
		run.runVersion += 1;
		run.updatedAt = now();
		this.emit(run, buffer, "run.cancelled");
		await this.observe(definition, run, buffer.events);
		await this.store.commitRun({
			run,
			...buffer,
			expectedRunVersion: persistedRunVersion,
		});
		const response = view(run);
		await this.store.putReceipt(scope, idempotencyKey, {
			requestDigest,
			runId,
			response,
		});
		return response;
	}

	private async replay(
		receipt: IdempotencyReceipt,
		requestDigest: string,
	): Promise<RunView> {
		if (receipt.requestDigest !== requestDigest) {
			throw new KernelError("IDEMPOTENCY_KEY_REUSED", receipt.runId);
		}
		return receipt.response ?? view(await this.store.loadRun(receipt.runId));
	}

	private position(definition: FixedRunDefinition, run: RunProjection) {
		const stage = definition.stages[run.stageIndex];
		if (!stage || stage.workflowStageId !== run.stageId) {
			throw new KernelError("RUN_POSITION_INVALID", run.stageId);
		}
		return { stage, step: this.step(stage, run.stepId) };
	}

	private step(stage: FixedStageDefinition, stepId: string): StepDeclaration {
		const step = stage.declaration.steps.find((item) => item.id === stepId);
		if (!step) throw new KernelError("STEP_NOT_FOUND", stepId);
		return step;
	}

	private async enterStage(
		definition: FixedRunDefinition,
		run: RunProjection,
		buffer: OperationBuffer,
	): Promise<void> {
		const stage = definition.stages[run.stageIndex];
		const workflowStage = definition.workflow.stages[run.stageIndex];
		if (!stage || !workflowStage)
			throw new KernelError("STAGE_INDEX_INVALID", String(run.stageIndex));
		run.stageId = stage.workflowStageId;
		run.stepId = stage.declaration.entry;
		let input: JsonValue = mapReferences(workflowStage.input, run);
		input = await this.runHooks(
			stage,
			"stage",
			undefined,
			"before",
			input,
			run,
		);
		validateContract(
			stage.contracts[stage.declaration.input.contract]?.schema ?? {},
			input,
			`${stage.workflowStageId}.input`,
		);
		run.stageInputs[stage.workflowStageId] = cloneJson(input);
		run.latestStepResults[stage.workflowStageId] = {};
		run.transitionCount = 0;
		run.currentTransition = undefined;
		this.emit(run, buffer, "stage.started", { stageId: run.stageId });
	}

	private async advance(
		definition: FixedRunDefinition,
		run: RunProjection,
		buffer: OperationBuffer,
	): Promise<void> {
		while (run.status === "running") {
			const { stage, step } = this.position(definition, run);
			const binding = stage.executors[step.id];
			if (!binding) throw new KernelError("EXECUTOR_BINDING_MISSING", step.id);
			const executor = this.executors.get(binding.id, binding.version);
			if (!executor) {
				this.fail(
					run,
					buffer,
					new KernelError(
						"EXTENSION_VERSION_UNAVAILABLE",
						`${binding.id}@${binding.version}`,
					),
				);
				break;
			}
			this.emit(run, buffer, "step.started", { stepId: step.id });
			const startedAt = now();
			try {
				const signal = await executor.execute(
					await this.executorContext(definition, stage, step, run),
				);
				await this.applySignal(definition, stage, step, run, buffer, signal);
				this.attempt(
					run,
					buffer,
					stage.workflowStageId,
					step.id,
					binding.id,
					binding.version,
					startedAt,
					signal,
				);
			} catch (error) {
				this.attempt(
					run,
					buffer,
					stage.workflowStageId,
					step.id,
					binding.id,
					binding.version,
					startedAt,
					{
						kind: "failed",
						error: {
							code: "EXECUTION_FAILED",
							message: error instanceof Error ? error.message : "Unknown error",
						},
					},
				);
				this.fail(run, buffer, error);
			}
		}
		run.updatedAt = now();
	}

	private async executorContext(
		definition: FixedRunDefinition,
		stage: FixedStageDefinition,
		step: StepDeclaration,
		run: RunProjection,
	): Promise<ExecutorContext> {
		let input: JsonValue = mapReferences(step.input.from, run);
		input = await this.runHooks(stage, "step", step.id, "before", input, run);
		validateContract(
			stage.contracts[step.input.contract]?.schema ?? {},
			input,
			`${run.stageId}.${step.id}.input`,
		);
		const states = Object.fromEntries(
			Object.entries(step.states).map(([state, declaration]) => [
				state,
				{
					declaration,
					schema: declaration.output
						? stage.contracts[declaration.output.contract]?.schema
						: undefined,
				},
			]),
		);
		const binding = stage.executors[step.id];
		if (!binding) throw new KernelError("EXECUTOR_BINDING_MISSING", step.id);
		return {
			runId: run.id,
			workflowId: definition.workflow.id,
			stageId: run.stageId,
			stepId: step.id,
			definitionDigest: definition.digest,
			input,
			metadata: cloneJson(run.metadata),
			binding,
			states,
		};
	}

	private async applySignal(
		definition: FixedRunDefinition,
		stage: FixedStageDefinition,
		step: StepDeclaration,
		run: RunProjection,
		buffer: OperationBuffer,
		signal: ExecutorSignal,
	): Promise<void> {
		if (signal.kind === "failed") {
			this.fail(
				run,
				buffer,
				new KernelError(signal.error.code, signal.error.message),
			);
			return;
		}
		if (signal.kind === "suspended") {
			run.status = "waiting";
			run.pending = {
				id: crypto.randomUUID(),
				kind: "executor",
				stageId: run.stageId,
				stepId: step.id,
				request: cloneJson(signal.request),
				inputSchema: cloneJson(signal.inputSchema),
				resumeToken: signal.resumeToken,
			};
			this.emit(run, buffer, "executor.suspended", { stepId: step.id });
			return;
		}
		const state = step.states[signal.state];
		if (!state)
			throw new KernelError("UNKNOWN_STEP_STATE", `${step.id}.${signal.state}`);
		let output = signal.output;
		if (output !== undefined)
			output = await this.runHooks(
				stage,
				"step",
				step.id,
				"after",
				output,
				run,
			);
		if (state.output) {
			if (output === undefined)
				throw new KernelError(
					"STATE_OUTPUT_REQUIRED",
					`${step.id}.${signal.state}`,
				);
			validateContract(
				stage.contracts[state.output.contract]?.schema ?? {},
				output,
				`${step.id}.${signal.state}.output`,
			);
		} else if (output !== undefined) {
			throw new KernelError(
				"UNDECLARED_STATE_OUTPUT",
				`${step.id}.${signal.state}`,
			);
		}
		let stepResults = run.latestStepResults[run.stageId];
		if (!stepResults) {
			stepResults = {};
			run.latestStepResults[run.stageId] = stepResults;
		}
		stepResults[step.id] = {
			state: signal.state,
			output,
		};
		this.emit(run, buffer, "step.state-produced", {
			stepId: step.id,
			state: signal.state,
		});
		if (state.wait) {
			run.status = "waiting";
			run.pending = {
				id: crypto.randomUUID(),
				kind: "state",
				stageId: run.stageId,
				stepId: step.id,
				state: signal.state,
				output,
				inputContract: state.wait.input.contract,
				inputSchema: cloneJson(
					stage.contracts[state.wait.input.contract]?.schema ?? {},
				),
			};
			this.emit(run, buffer, "step.waiting", {
				stepId: step.id,
				state: signal.state,
			});
			return;
		}
		run.currentTransition = { fromStep: step.id, state: signal.state, output };
		await this.route(definition, stage, step, run, buffer, signal.state);
	}

	private async route(
		definition: FixedRunDefinition,
		stage: FixedStageDefinition,
		step: StepDeclaration,
		run: RunProjection,
		buffer: OperationBuffer,
		state: string,
	): Promise<void> {
		const target = step.on[state];
		if (!target)
			throw new KernelError("ROUTE_NOT_FOUND", `${step.id}.${state}`);
		run.transitionCount += 1;
		if (run.transitionCount > stage.declaration.maxTransitions) {
			throw new KernelError("STAGE_TRANSITION_LIMIT", run.stageId);
		}
		this.emit(run, buffer, "step.transitioned", { stepId: step.id, state });
		if (target !== "$complete") {
			run.stepId = target;
			return;
		}
		let stageOutput: JsonValue = mapReferences(
			stage.declaration.output.from,
			run,
		);
		stageOutput = await this.runHooks(
			stage,
			"stage",
			undefined,
			"after",
			stageOutput,
			run,
		);
		validateContract(
			stage.contracts[stage.declaration.output.contract]?.schema ?? {},
			stageOutput,
			`${run.stageId}.output`,
		);
		run.stageOutputs[run.stageId] = cloneJson(stageOutput);
		this.emit(run, buffer, "stage.completed", { stageId: run.stageId });
		if (run.stageIndex + 1 < definition.stages.length) {
			run.stageIndex += 1;
			await this.enterStage(definition, run, buffer);
			return;
		}
		const workflowOutput = mapReferences(definition.workflow.output.from, run);
		validateContract(
			definition.workflowContracts[definition.workflow.output.contract]
				?.schema ?? {},
			workflowOutput,
			"workflow.output",
		);
		run.workflowOutput = cloneJson(workflowOutput);
		run.status = "completed";
		this.emit(run, buffer, "run.completed");
	}

	private async runHooks(
		stage: FixedStageDefinition,
		scope: "stage" | "step",
		stepId: string | undefined,
		phase: "before" | "after",
		initial: JsonValue,
		run: RunProjection,
	): Promise<JsonValue> {
		const prefix =
			scope === "stage" ? `stage:${phase}:` : `step:${stepId}:${phase}:`;
		let value = initial;
		for (const [key, binding] of Object.entries(stage.hooks).sort()) {
			if (!key.startsWith(prefix)) continue;
			const hook = this.hooks.get(binding.id, binding.version);
			if (!hook)
				throw new KernelError(
					"EXTENSION_VERSION_UNAVAILABLE",
					`${binding.id}@${binding.version}`,
				);
			const operation = phase === "before" ? hook.before : hook.after;
			if (operation) {
				value = await operation.call(hook, value, {
					runId: run.id,
					stageId: run.stageId,
					stepId,
					metadata: run.metadata,
					binding,
				});
			}
		}
		return value;
	}

	private async observe(
		definition: FixedRunDefinition,
		run: RunProjection,
		events: RunEvent[],
	): Promise<void> {
		for (const event of events) {
			const stage = definition.stages.find(
				(item) => item.workflowStageId === event.stageId,
			);
			if (!stage) continue;
			for (const [key, binding] of Object.entries(stage.hooks).sort()) {
				const stageObserver = key.startsWith("stage:observe:");
				const stepObserver =
					event.stepId && key.startsWith(`step:${event.stepId}:observe:`);
				if (!stageObserver && !stepObserver) continue;
				const hook = this.hooks.get(binding.id, binding.version);
				try {
					await hook?.observe?.(event, {
						runId: run.id,
						stageId: event.stageId ?? run.stageId,
						stepId: event.stepId,
						metadata: run.metadata,
						binding,
					});
				} catch {
					// Observer failures are intentionally non-fatal.
				}
			}
		}
	}

	private emit(
		run: RunProjection,
		buffer: OperationBuffer,
		type: string,
		fields: Partial<
			Pick<RunEvent, "stageId" | "stepId" | "state" | "data">
		> = {},
	): void {
		run.eventSequence += 1;
		buffer.events.push({
			schemaVersion: "kernel.event/v1",
			runId: run.id,
			sequence: run.eventSequence,
			type,
			at: now(),
			stageId: fields.stageId ?? run.stageId,
			stepId: fields.stepId,
			state: fields.state,
			data: fields.data,
		});
	}

	private attempt(
		run: RunProjection,
		buffer: OperationBuffer,
		stageId: string,
		stepId: string,
		executorId: string,
		executorVersion: string,
		startedAt: string,
		signal: ExecutorSignal,
	): void {
		run.attemptSequence += 1;
		buffer.attempts.push({
			schemaVersion: "kernel.attempt/v1",
			runId: run.id,
			sequence: run.attemptSequence,
			stageId,
			stepId,
			executorId,
			executorVersion,
			startedAt,
			finishedAt: now(),
			outcome: signal.kind,
			state: signal.kind === "completed" ? signal.state : undefined,
			error: signal.kind === "failed" ? signal.error : undefined,
		});
	}

	private fail(
		run: RunProjection,
		buffer: OperationBuffer,
		error: unknown,
	): void {
		const normalized =
			error instanceof KernelError
				? { code: error.code, message: error.message, details: error.details }
				: {
						code: "EXECUTION_FAILED",
						message:
							error instanceof Error
								? error.message
								: "Unknown execution failure",
					};
		run.status = "failed";
		run.pending = undefined;
		run.error = normalized;
		this.emit(run, buffer, "run.failed", {
			stepId: run.stepId,
			data: { code: normalized.code },
		});
	}
}
