import type { WorkflowDeclaration } from "#kernel/api";
import contracts from "./specification/contracts.schema.json";
import workflow from "./specification/workflow.json";

export const builtInWorkflowRefs = ["workflow/specification"] as const;

export function workflowDefinitionBundle() {
	return {
		workflows: {
			"workflow/specification": workflow as WorkflowDeclaration,
		},
		resources: {
			"schema/workflow/specification": {
				id: "schema/workflow/specification",
				version: "1.0.0",
				mediaType: "application/schema+json",
				content: contracts,
			},
		},
	};
}
