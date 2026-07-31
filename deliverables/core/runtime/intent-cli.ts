#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { InteractionResponse, JsonObject } from "../../../kernel/index.ts";
import { IntentService } from "./intent-service.ts";

function print(value: unknown): void {
	process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function fail(message: string): never {
	throw new Error(message);
}

async function readJson(argument: string): Promise<JsonObject> {
	const content = argument.startsWith("@")
		? await readFile(resolve(process.cwd(), argument.slice(1)), "utf8")
		: argument;
	let value: unknown;
	try {
		value = JSON.parse(content);
	} catch {
		return fail("Submitted Step output must be valid JSON");
	}
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return fail("Submitted Step output must be a JSON object");
	}
	return value as JsonObject;
}

async function main(): Promise<void> {
	const [command, ...arguments_] = process.argv.slice(2);
	const service = new IntentService(process.cwd());

	if (command === "start") {
		const [operation, ...intentParts] = arguments_;
		if (!operation || intentParts.length === 0) {
			fail("Use `intent-loom start <operation> <intent>`");
		}
		print(await service.start(operation, intentParts.join(" ")));
	} else if (command === "status") {
		const [runId] = arguments_;
		if (!runId) fail("Use `intent-loom status <run-id>`");
		print(await service.status(runId));
	} else if (command === "submit-agent") {
		const [runId, stepId, output] = arguments_;
		if (!runId || !stepId || !output) {
			fail("Use `intent-loom submit-agent <run-id> <step-id> <json|@file>`");
		}
		print(await service.submitAgent(runId, stepId, await readJson(output)));
	} else if (command === "respond") {
		const [runId, response] = arguments_;
		if (!runId || !response) {
			fail("Use `intent-loom respond <run-id> <json|@file>`");
		}
		print(
			await service.respond(
				runId,
				(await readJson(response)) as unknown as InteractionResponse,
			),
		);
	} else {
		fail("Use `intent-loom start`, `status`, `submit-agent`, or `respond`");
	}
}

try {
	await main();
} catch (error) {
	process.stderr.write(
		`${error instanceof Error ? error.message : String(error)}\n`,
	);
	process.exitCode = 1;
}
