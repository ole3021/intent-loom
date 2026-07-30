import { IntentTestError } from "../kernel/contracts/errors.ts";
import type { CompleteIntentTestResult } from "../kernel/contracts/types.ts";
import { validatePreparedSpecificationCandidate } from "../kernel/index.ts";
import { readControlledCandidateContent } from "./artifact-workspace.ts";
import { authorizeToolExecution } from "./authorization.ts";
import type { ValidateCandidateInput } from "./contracts.ts";

export async function validateCandidate(
	input: ValidateCandidateInput,
): Promise<CompleteIntentTestResult> {
	if ("candidateContent" in input) {
		throw new IntentTestError(
			"INVALID_TOOL_INPUT",
			"validate_candidate does not accept candidateContent; call write_candidate first",
		);
	}
	const { workspaceRoot } = await authorizeToolExecution(
		input,
		"validate_candidate",
	);
	await readControlledCandidateContent(workspaceRoot, input.executionId);
	return validatePreparedSpecificationCandidate({
		workspaceRoot,
		executionId: input.executionId,
	});
}
