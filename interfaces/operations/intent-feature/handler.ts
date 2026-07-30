#!/usr/bin/env bun

// Shared platform-neutral bridge for Specification formalization in intent.feature.
import {
	IntentTestError,
	prepareIntentFeature,
} from "../../../kernel/index.ts";
import type {
	RecordClarificationInput,
	WriteSpecificationReviewInput,
} from "../../../tools/index.ts";
import {
	formalizeCandidate,
	getStageContext,
	readCandidate,
	readSpecificationReview,
	recordClarification,
	validateCandidate,
	writeCandidate,
	writeSpecificationReview,
} from "../../../tools/index.ts";

function option(args: string[], name: string): string | undefined {
	const index = args.indexOf(name);
	if (index < 0) return undefined;
	const value = args[index + 1];
	if (!value || value.startsWith("--")) {
		throw new IntentTestError(
			"MISSING_OPTION_VALUE",
			`${name} requires a value`,
		);
	}
	return value;
}

async function readStandardInput(): Promise<string> {
	const chunks: Buffer[] = [];
	for await (const chunk of process.stdin) {
		chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
	}
	return Buffer.concat(chunks).toString("utf8");
}

function requireExecution(args: string[], command: string): string {
	const executionId = option(args, "--execution");
	if (!executionId) {
		throw new IntentTestError(
			"MISSING_EXECUTION",
			`Usage: bun run intent:feature ${command} --execution <execution-id>`,
		);
	}
	return executionId;
}

async function main(): Promise<void> {
	const args = process.argv.slice(2).filter((arg) => arg !== "--");
	const command = args[0];
	const workspaceRoot = process.cwd();

	if (command === "prepare") {
		const goal = option(args, "--goal");
		if (!goal) {
			throw new IntentTestError(
				"MISSING_INTENT",
				'Usage: bun run intent:feature prepare --goal "<goal>"',
			);
		}
		console.log(
			JSON.stringify(
				await prepareIntentFeature({
					workspaceRoot,
					intent: goal,
					workflowId: option(args, "--workflow") ?? "feature-delivery",
					route: option(args, "--route") ?? "feature-delivery",
				}),
				null,
				2,
			),
		);
		return;
	}

	if (command === "stage-context") {
		const executionId = requireExecution(args, command);
		console.log(
			JSON.stringify(
				await getStageContext({
					workspaceRoot,
					executionId,
					stageId: "specification",
				}),
				null,
				2,
			),
		);
		return;
	}

	if (command === "read-candidate") {
		const executionId = requireExecution(args, command);
		console.log(
			JSON.stringify(
				await readCandidate({
					workspaceRoot,
					executionId,
					stageId: "specification",
				}),
				null,
				2,
			),
		);
		return;
	}

	if (command === "write-candidate") {
		const executionId = requireExecution(args, command);
		console.log(
			JSON.stringify(
				await writeCandidate({
					workspaceRoot,
					executionId,
					stageId: "specification",
					candidateContent: await readStandardInput(),
				}),
				null,
				2,
			),
		);
		return;
	}

	if (command === "write-review") {
		const executionId = requireExecution(args, command);
		const payload = JSON.parse(await readStandardInput()) as Pick<
			WriteSpecificationReviewInput,
			"review"
		>;
		console.log(
			JSON.stringify(
				await writeSpecificationReview({
					workspaceRoot,
					executionId,
					stageId: "specification",
					review: payload.review,
				}),
				null,
				2,
			),
		);
		return;
	}

	if (command === "read-review") {
		const executionId = requireExecution(args, command);
		console.log(
			JSON.stringify(
				await readSpecificationReview({
					workspaceRoot,
					executionId,
					stageId: "specification",
				}),
				null,
				2,
			),
		);
		return;
	}

	if (command === "clarify") {
		const executionId = requireExecution(args, command);
		const payload = JSON.parse(await readStandardInput()) as Pick<
			RecordClarificationInput,
			"responses"
		>;
		console.log(
			JSON.stringify(
				await recordClarification({
					workspaceRoot,
					executionId,
					stageId: "specification",
					responses: payload.responses,
				}),
				null,
				2,
			),
		);
		return;
	}

	if (command === "complete") {
		const executionId = requireExecution(args, command);
		const validation = await validateCandidate({
			workspaceRoot,
			executionId,
			stageId: "specification",
		});
		if (validation.status !== "candidate-ready") {
			console.log(JSON.stringify(validation, null, 2));
			process.exitCode = 2;
			return;
		}
		const formalization = await formalizeCandidate({
			workspaceRoot,
			executionId,
			stageId: "specification",
		});
		console.log(
			JSON.stringify(
				{
					status: "specification-formalized",
					executionId,
					executionStatus: "FORMALIZED",
					candidatePath: validation.candidatePath,
					specificationReviewPath: validation.specificationReviewPath,
					specificationReview: validation.specificationReview,
					semanticReviewResultPath: validation.semanticReviewResultPath,
					semanticReviewResult: validation.semanticReviewResult,
					gateResultPath: validation.gateResultPath,
					gateResult: validation.gateResult,
					formalizationResultPath: `.loom/executions/${executionId}/formalization-result.json`,
					formalization,
					pendingAction: {
						kind: "continue-workflow",
						message:
							"Specification formalized. Solution, Delivery, and Verification remain deferred.",
					},
				},
				null,
				2,
			),
		);
		return;
	}

	throw new IntentTestError(
		"INVALID_COMMAND",
		"Usage: bun run intent:feature <prepare|stage-context|read-candidate|write-candidate|read-review|write-review|clarify|complete> [options]",
	);
}

try {
	await main();
} catch (error) {
	const payload =
		error instanceof IntentTestError
			? { status: "error", code: error.code, message: error.message }
			: {
					status: "error",
					code: "UNEXPECTED_ERROR",
					message: error instanceof Error ? error.message : String(error),
				};
	console.error(JSON.stringify(payload, null, 2));
	process.exitCode = 1;
}
