import { IntentTestError } from "../kernel/contracts/errors.ts";
import {
	executionPath,
	readExecutionText,
	sha256,
	writeExecutionText,
} from "../kernel/execution/execution-store.ts";
import { authorizeToolExecution } from "./authorization.ts";
import type {
	ReadCandidateResult,
	ToolExecutionInput,
	WriteCandidateInput,
	WriteCandidateResult,
} from "./contracts.ts";
import { toolResultSchemas } from "./contracts.ts";

function candidateNotFound(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		error.code === "ENOENT"
	);
}

export async function readControlledCandidateContent(
	workspaceRoot: string,
	executionId: string,
): Promise<string> {
	try {
		return await readExecutionText(
			workspaceRoot,
			executionId,
			"candidate.yaml",
		);
	} catch (error) {
		if (candidateNotFound(error)) {
			throw new IntentTestError(
				"CANDIDATE_NOT_FOUND",
				`Candidate has not been written for execution ${executionId}`,
			);
		}
		throw error;
	}
}

export async function writeControlledCandidateContent(
	workspaceRoot: string,
	executionId: string,
	candidateContent: string,
): Promise<string> {
	if (candidateContent.trim() === "") {
		throw new IntentTestError(
			"INVALID_CANDIDATE",
			"Candidate content must not be empty",
		);
	}
	await writeExecutionText(
		workspaceRoot,
		executionId,
		"candidate.yaml",
		candidateContent,
	);
	return readControlledCandidateContent(workspaceRoot, executionId);
}

export async function readCandidate(
	input: ToolExecutionInput,
): Promise<ReadCandidateResult> {
	const { workspaceRoot } = await authorizeToolExecution(
		input,
		"read_candidate",
	);
	const candidateContent = await readControlledCandidateContent(
		workspaceRoot,
		input.executionId,
	);
	return {
		schemaVersion: toolResultSchemas.artifactWorkspace,
		operation: "read",
		executionId: input.executionId,
		stageId: input.stageId,
		candidatePath: executionPath(input.executionId, "candidate.yaml"),
		candidateDigest: sha256(candidateContent),
		byteLength: Buffer.byteLength(candidateContent),
		candidateContent,
	};
}

export async function writeCandidate(
	input: WriteCandidateInput,
): Promise<WriteCandidateResult> {
	const { workspaceRoot } = await authorizeToolExecution(
		input,
		"write_candidate",
	);
	const persisted = await writeControlledCandidateContent(
		workspaceRoot,
		input.executionId,
		input.candidateContent,
	);
	return {
		schemaVersion: toolResultSchemas.artifactWorkspace,
		operation: "write",
		executionId: input.executionId,
		stageId: input.stageId,
		candidatePath: executionPath(input.executionId, "candidate.yaml"),
		candidateDigest: sha256(persisted),
		byteLength: Buffer.byteLength(persisted),
	};
}
