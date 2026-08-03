import type {
	AgentExecutionOutput,
	AgentStep,
	ClarificationExecutionContext,
	InteractionExecutionContext,
	InteractionExecutionOutput,
	StepExecutionContext,
} from "../core/types.ts";

/** Runtime boundary for invoking the Agent bound to an Agent Step. */
export interface AgentAdapter {
	execute(
		context: StepExecutionContext<AgentStep>,
	): Promise<AgentExecutionOutput> | AgentExecutionOutput;
}

/** Runtime boundary for collecting the response required by an Interaction Step. */
export interface InteractionAdapter {
	execute(
		context: InteractionExecutionContext | ClarificationExecutionContext,
	): Promise<InteractionExecutionOutput> | InteractionExecutionOutput;
}

export interface KernelAdapters {
	agent: AgentAdapter;
	interaction: InteractionAdapter;
}
