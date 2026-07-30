#!/usr/bin/env bun

// Shared platform-neutral bridge for the candidate-only intent.test operation.
import { IntentTestError, prepareIntentTest } from "../../../kernel/index.ts";
import type {
	RecordClarificationInput,
	WriteSpecificationReviewInput,
} from "../../../tools/index.ts";
import {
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

async function main(): Promise<void> {
	const args = process.argv.slice(2).filter((arg) => arg !== "--");
	const command = args[0];
	const workspaceRoot = process.cwd();

	if (command === "prepare") {
		const intent = option(args, "--intent");
		if (!intent) {
			throw new IntentTestError(
				"MISSING_INTENT",
				'Usage: bun run intent:test prepare --intent "<intent>"',
			);
		}
		console.log(
			JSON.stringify(
				await prepareIntentTest({
					workspaceRoot,
					intent,
					workflowId: option(args, "--workflow") ?? "feature-delivery",
					route: option(args, "--route") ?? "test",
				}),
				null,
				2,
			),
		);
		return;
	}

	if (command === "stage-context") {
		const executionId = option(args, "--execution");
		if (!executionId) {
			throw new IntentTestError(
				"MISSING_EXECUTION",
				"Usage: bun run intent:test stage-context --execution <execution-id>",
			);
		}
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

	if (command === "write-candidate") {
		const executionId = option(args, "--execution");
		if (!executionId) {
			throw new IntentTestError(
				"MISSING_EXECUTION",
				"Usage: bun run intent:test write-candidate --execution <execution-id>",
			);
		}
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

	if (command === "read-candidate") {
		const executionId = option(args, "--execution");
		if (!executionId) {
			throw new IntentTestError(
				"MISSING_EXECUTION",
				"Usage: bun run intent:test read-candidate --execution <execution-id>",
			);
		}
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

	if (command === "write-review") {
		const executionId = option(args, "--execution");
		if (!executionId) {
			throw new IntentTestError(
				"MISSING_EXECUTION",
				"Usage: bun run intent:test write-review --execution <execution-id>",
			);
		}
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
		const executionId = option(args, "--execution");
		if (!executionId) {
			throw new IntentTestError(
				"MISSING_EXECUTION",
				"Usage: bun run intent:test read-review --execution <execution-id>",
			);
		}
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
		const executionId = option(args, "--execution");
		if (!executionId) {
			throw new IntentTestError(
				"MISSING_EXECUTION",
				"Usage: bun run intent:test clarify --execution <execution-id>",
			);
		}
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
		const executionId = option(args, "--execution");
		if (!executionId) {
			throw new IntentTestError(
				"MISSING_EXECUTION",
				"Usage: bun run intent:test complete --execution <execution-id>",
			);
		}
		const result = await validateCandidate({
			workspaceRoot,
			executionId,
			stageId: "specification",
		});
		console.log(JSON.stringify(result, null, 2));
		if (
			result.status === "blocked" ||
			result.status === "semantic-review-failed" ||
			result.status === "clarification-required"
		) {
			process.exitCode = 2;
		}
		return;
	}

	throw new IntentTestError(
		"INVALID_COMMAND",
		"Usage: bun run intent:test <prepare|stage-context|read-candidate|write-candidate|read-review|write-review|clarify|complete> [options]",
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
