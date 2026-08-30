import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createIntentLoomRuntime } from "./create-runtime.ts";

test("resolves every built-in v3 workflow with fixed Agent defaults and resources", async () => {
	const projectRoot = await mkdtemp(
		path.join(tmpdir(), "intent-loom-composition-"),
	);
	const runtime = createIntentLoomRuntime({ projectRoot });
	expect(runtime.workflows).toEqual([
		"workflow/specification",
		"workflow/solution",
		"workflow/implementation",
		"workflow/validation",
	]);
	for (const workflow of runtime.workflows) {
		const definition = await runtime.definitions.resolve(workflow);
		expect(definition.stages).toHaveLength(1);
		expect(definition.resources.length).toBeGreaterThan(0);
		expect(definition.digest).toHaveLength(64);
	}
});
