#!/usr/bin/env bun
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createIntentLoomRuntime } from "#composition";

function usage(): never {
	console.error(`Usage:
  intent-loom workflows
  intent-loom start <workflow-ref> --input <json|@file> [--key <key>]
  intent-loom get <run-id>
  intent-loom submit <run-id> <pending-id> <version> --input <json|@file> [--key <key>]
  intent-loom cancel <run-id> <version> [--key <key>]`);
	process.exit(2);
}

function option(name: string): string | undefined {
	const index = process.argv.indexOf(name);
	return index < 0 ? undefined : process.argv[index + 1];
}

async function jsonInput(value: string | undefined): Promise<unknown> {
	if (!value) usage();
	const content = value.startsWith("@")
		? await readFile(path.resolve(value.slice(1)), "utf8")
		: value;
	return JSON.parse(content);
}

const runtime = createIntentLoomRuntime({
	projectRoot: path.resolve(
		process.env.INTENT_LOOM_PROJECT_ROOT ?? process.cwd(),
	),
});
const [command, ...args] = process.argv.slice(2);

let result: unknown;
switch (command) {
	case "workflows":
		result = runtime.workflows;
		break;
	case "start":
		if (!args[0]) usage();
		result = await runtime.kernel.start(
			args[0],
			(await jsonInput(option("--input"))) as never,
			option("--key") ?? crypto.randomUUID(),
		);
		break;
	case "get":
		if (!args[0]) usage();
		result = await runtime.kernel.get(args[0]);
		break;
	case "submit":
		if (!args[0] || !args[1] || !args[2]) usage();
		result = await runtime.kernel.submit(
			args[0],
			args[1],
			(await jsonInput(option("--input"))) as never,
			Number(args[2]),
			option("--key") ?? crypto.randomUUID(),
		);
		break;
	case "cancel":
		if (!args[0] || !args[1]) usage();
		result = await runtime.kernel.cancel(
			args[0],
			Number(args[1]),
			option("--key") ?? crypto.randomUUID(),
		);
		break;
	default:
		usage();
}

console.log(JSON.stringify(result, null, 2));
