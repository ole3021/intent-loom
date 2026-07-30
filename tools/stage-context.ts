import { readCollaborationState } from "../kernel/execution/collaboration.ts";
import {
	executionPath,
	readExecutionText,
	sha256,
} from "../kernel/execution/execution-store.ts";
import { loadGateContract } from "../kernel/resolver/resources.ts";
import { authorizeToolExecution } from "./authorization.ts";
import type {
	BoundDefinition,
	StageContextPack,
	ToolExecutionInput,
} from "./contracts.ts";
import { toolResultSchemas } from "./contracts.ts";

function boundDefinition<T>(resource: {
	ref: string;
	path: string;
	digest: string;
	definition: T;
}): BoundDefinition<T> {
	return {
		ref: resource.ref,
		path: resource.path,
		digest: resource.digest,
		definition: resource.definition,
	};
}

export async function getStageContext(
	input: ToolExecutionInput,
): Promise<StageContextPack> {
	const { workspaceRoot, request, workflow, stage, artifacts, agent, binding } =
		await authorizeToolExecution(input, "get_stage_context");
	const { gate } = await loadGateContract(workspaceRoot, binding.gateRef);
	const requestPath = executionPath(input.executionId, "request.json");
	const requestDigest = sha256(
		await readExecutionText(workspaceRoot, input.executionId, "request.json"),
	);
	const collaboration = await readCollaborationState(
		workspaceRoot,
		input.executionId,
	);

	return {
		schemaVersion: toolResultSchemas.stageContext,
		executionId: input.executionId,
		stageId: input.stageId,
		sections: [
			{
				kind: "stage-inputs",
				items: stage.definition.input.map((slot) => ({
					artifactRef: slot.artifactRef,
					cardinality: slot.cardinality,
					value: structuredClone(request.intentInput),
					provenance: {
						path: requestPath,
						digest: requestDigest,
					},
				})),
			},
			{
				kind: "applicable-contexts",
				items: [],
				availability: "not-present-in-current-stage-input",
			},
			{
				kind: "bound-definitions",
				workflow: {
					ref: workflow.definition.id,
					path: workflow.path,
					digest: workflow.digest,
					definition: workflow.definition,
				},
				stage: boundDefinition(stage),
				agent: boundDefinition(agent),
				gate: boundDefinition(gate),
				artifacts: artifacts.map(boundDefinition),
			},
			{
				kind: "decisions-and-questions",
				confirmedDecisions: collaboration.confirmedDecisions,
				pendingQuestions: collaboration.pendingQuestions,
				availability: "persisted",
			},
			{
				kind: "scoped-sources",
				items: [],
				availability: "not-implemented",
			},
		],
		limitations: [
			"The current Specification input contains no formal CTX artifacts.",
			"On-demand project or user source retrieval is not implemented.",
		],
	};
}
