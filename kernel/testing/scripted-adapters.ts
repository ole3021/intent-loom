import { InteractionRequiredError, KernelError } from "../core/errors.ts";
import type {
	AgentExecutionOutput,
	AgentStep,
	ClarificationExecutionContext,
	InteractionExecutionContext,
	InteractionExecutionOutput,
	StepExecutionContext,
} from "../core/types.ts";
import type { AgentAdapter, InteractionAdapter } from "../ports/adapters.ts";

export type ScriptedAgentValue =
	| AgentExecutionOutput
	| Error
	| ((
			context: StepExecutionContext<AgentStep>,
	  ) => Promise<AgentExecutionOutput> | AgentExecutionOutput);

export type ScriptedInteractionValue =
	| InteractionExecutionOutput
	| Error
	| ((
			context: InteractionExecutionContext | ClarificationExecutionContext,
	  ) => Promise<InteractionExecutionOutput> | InteractionExecutionOutput);

export class ScriptedAgentAdapter implements AgentAdapter {
	private readonly scripts: Map<string, ScriptedAgentValue[]>;

	constructor(scripts: Record<string, ScriptedAgentValue[]>) {
		this.scripts = new Map(
			Object.entries(scripts).map(([stepId, values]) => [stepId, [...values]]),
		);
	}

	async execute(
		context: StepExecutionContext<AgentStep>,
	): Promise<AgentExecutionOutput> {
		const value = this.scripts.get(context.step.id)?.shift();
		if (!value) {
			throw new KernelError(
				"AGENT_RESPONSE_UNAVAILABLE",
				`No controlled Agent response is available for Step ${context.step.id}`,
			);
		}
		if (value instanceof Error) throw value;
		return typeof value === "function" ? value(context) : value;
	}
}

export class ScriptedInteractionAdapter implements InteractionAdapter {
	private readonly scripts: Map<string, ScriptedInteractionValue[]>;

	constructor(scripts: Record<string, ScriptedInteractionValue[]> = {}) {
		this.scripts = new Map(
			Object.entries(scripts).map(([stepId, values]) => [stepId, [...values]]),
		);
	}

	async execute(
		context: InteractionExecutionContext | ClarificationExecutionContext,
	): Promise<InteractionExecutionOutput> {
		const value =
			this.scripts.get(context.step.id)?.shift() ??
			this.scripts.get("clarification")?.shift();
		if (!value) {
			throw new InteractionRequiredError(
				`Step ${context.step.id} is waiting for a controlled user answer`,
			);
		}
		if (value instanceof Error) throw value;
		return typeof value === "function" ? value(context) : value;
	}
}
