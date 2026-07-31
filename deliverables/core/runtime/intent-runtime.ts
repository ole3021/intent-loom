import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";

interface CommandDefinition {
	operations: Record<string, { workflowRef: string }>;
}

export async function workflowFor(
	operation: string,
	definitionRoot: string,
): Promise<string> {
	const command = parse(
		await readFile(join(definitionRoot, "commands", "intent.yaml"), "utf8"),
	) as CommandDefinition;
	const workflowRef = command.operations?.[operation]?.workflowRef;
	if (!workflowRef)
		throw new Error(`Unknown Intent Loom operation: ${operation}`);
	return workflowRef;
}
