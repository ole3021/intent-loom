import { writeExecutionJson } from "../kernel/execution/execution-store.ts";
import { formalizeSpecificationCandidate } from "../kernel/formalization/formal-artifacts.ts";
import { authorizeToolExecution } from "./authorization.ts";
import type {
	FormalizeCandidateInput,
	FormalizeCandidateResult,
} from "./contracts.ts";

export async function formalizeCandidate(
	input: FormalizeCandidateInput,
): Promise<FormalizeCandidateResult> {
	const { workspaceRoot } = await authorizeToolExecution(
		input,
		"formalize_candidate",
	);
	const result = await formalizeSpecificationCandidate(
		workspaceRoot,
		input.executionId,
	);
	await writeExecutionJson(
		workspaceRoot,
		input.executionId,
		"formalization-result.json",
		result,
	);
	return result;
}
