import { IntentTestError } from "../kernel/contracts/errors.ts";
import type {
	ArtifactDefinition,
	ExecutionRequestRecord,
	LoadedResource,
	LoadedWorkflow,
	StageBinding,
	StageContractDefinition,
} from "../kernel/contracts/types.ts";
import { loadPreparedSpecificationExecution } from "../kernel/execution/prepared-execution.ts";
import { loadWorkflowDefinition } from "../kernel/resolver/definitions.ts";
import {
	assertAgentStageToolAccess,
	type LoadedAgentResource,
	loadAgentResource,
	loadStageContractGraph,
} from "../kernel/resolver/resources.ts";
import type { ToolExecutionInput } from "./contracts.ts";

export interface AuthorizedToolExecution {
	workspaceRoot: string;
	request: ExecutionRequestRecord;
	workflow: LoadedWorkflow;
	stage: LoadedResource<StageContractDefinition>;
	artifacts: Array<LoadedResource<ArtifactDefinition>>;
	agent: LoadedAgentResource;
	binding: StageBinding;
}

export async function authorizeToolExecution(
	input: ToolExecutionInput,
	toolName: string,
): Promise<AuthorizedToolExecution> {
	const { workspaceRoot, request } =
		await loadPreparedSpecificationExecution(input);
	if (request.stage !== input.stageId) {
		throw new IntentTestError(
			"EXECUTION_MISMATCH",
			`Execution stage ${request.stage} does not match ${input.stageId}`,
		);
	}

	const workflow = await loadWorkflowDefinition(workspaceRoot);
	if (
		workflow.definition.id !== request.workflow.id ||
		workflow.path !== request.workflow.path
	) {
		throw new IntentTestError(
			"EXECUTION_MISMATCH",
			"Prepared Workflow does not match the current definition",
		);
	}
	const binding = workflow.definition.stages[input.stageId];
	if (!binding?.stageRef) {
		throw new IntentTestError(
			"MISSING_STAGE_CONTRACT",
			`Stage ${input.stageId} must declare a stageRef`,
		);
	}
	const { stage, artifacts } = await loadStageContractGraph(
		workspaceRoot,
		binding.stageRef,
	);
	if (stage.definition.id !== input.stageId) {
		throw new IntentTestError(
			"STAGE_BINDING_MISMATCH",
			`Stage ${input.stageId} resolves to ${stage.definition.id}`,
		);
	}
	const agent = await loadAgentResource(workspaceRoot, binding.agentRef);
	assertAgentStageToolAccess(stage, agent, toolName);

	return {
		workspaceRoot,
		request,
		workflow,
		stage,
		artifacts,
		agent,
		binding,
	};
}
