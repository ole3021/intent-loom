import { afterEach, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import type { JsonObject } from "../core/types.ts";
import { createDefaultRuleRegistry, GateRunner, Resolver } from "../index.ts";
import { createSpecificationMvpDefinitionRoot } from "../testing/fixture-workspace.ts";
import { validDraft } from "./fixtures.ts";

const temporaryWorkspaces: string[] = [];

afterEach(async () => {
	await Promise.all(
		temporaryWorkspaces
			.splice(0)
			.map((path) => rm(path, { recursive: true, force: true })),
	);
});

async function evaluate(draft: JsonObject) {
	const workspaceRoot = await createSpecificationMvpDefinitionRoot();
	temporaryWorkspaces.push(workspaceRoot);
	const rules = createDefaultRuleRegistry();
	const definition = await new Resolver(workspaceRoot, rules).resolve(
		"workflow/specification-mvp",
	);
	const gate = definition.gates["gate/specification"];
	if (!gate) throw new Error("Fixture Gate is unavailable");
	const output =
		definition.stage.definition.outputs[gate.definition.appliesTo.output];
	const artifact = (
		output ? definition.artifacts[output.artifactRef] : undefined
	)?.definition;
	if (!artifact) throw new Error("Fixture output Artifact is unavailable");
	return new GateRunner(rules).evaluate(gate.definition, draft, artifact, {
		"input-intent": {
			schemaVersion: "intent-loom.source/input-intent/v1",
			ref: "input-intent",
		},
	});
}

function failedRule(
	gateResult: Awaited<ReturnType<typeof evaluate>>,
	ruleRef: string,
) {
	return gateResult.rules.find((rule) => rule.ruleRef === ruleRef);
}

describe("Specification Gate Rules", () => {
	test("schema-conformance rejects a missing required Artifact field", async () => {
		const draft = validDraft();
		delete draft.artifactId;
		const gateResult = await evaluate(draft);

		expect(gateResult.verified).toBe(false);
		expect(
			failedRule(gateResult, "kernel.rule/schema-conformance")?.reasons,
		).toContain("$/artifactId is required");
	});

});
