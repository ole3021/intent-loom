import { IntentTestError } from "../kernel/contracts/errors.ts";
import { recordClarificationResponses } from "../kernel/execution/collaboration.ts";
import { authorizeToolExecution } from "./authorization.ts";
import type {
	RecordClarificationInput,
	RecordClarificationResult,
} from "./contracts.ts";
import { toolResultSchemas } from "./contracts.ts";

export async function recordClarification(
	input: RecordClarificationInput,
): Promise<RecordClarificationResult> {
	if (!Array.isArray(input.responses)) {
		throw new IntentTestError(
			"INVALID_TOOL_INPUT",
			"record_clarification requires a responses array",
		);
	}
	const { workspaceRoot } = await authorizeToolExecution(
		input,
		"record_clarification",
	);
	const state = await recordClarificationResponses(
		workspaceRoot,
		input.executionId,
		input.responses,
	);
	return {
		schemaVersion: toolResultSchemas.collaboration,
		operation: "record-clarification",
		executionId: input.executionId,
		stageId: input.stageId,
		state,
	};
}
