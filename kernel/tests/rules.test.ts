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
	test("schema-conformance rejects a missing declared component", async () => {
		const draft = validDraft();
		delete draft.intent;
		const gateResult = await evaluate(draft);

		expect(gateResult.verified).toBe(false);
		expect(
			failedRule(gateResult, "kernel.rule/schema-conformance")?.reasons,
		).toContain("$/intent is required");
	});

	test("identity-integrity rejects duplicate nested identities", async () => {
		const draft = validDraft();
		const feature = (draft.features as JsonObject[])[0] as JsonObject;
		const criterion = (
			feature.acceptanceCriteria as JsonObject[]
		)[0] as JsonObject;
		criterion.id = "REQ-001";
		const gateResult = await evaluate(draft);

		expect(gateResult.verified).toBe(false);
		expect(
			failedRule(gateResult, "kernel.rule/identity-integrity")?.reasons.some(
				(reason) => reason.includes("duplicates identity REQ-001"),
			),
		).toBe(true);
	});

	test("reference-integrity rejects a dangling local reference", async () => {
		const draft = validDraft();
		const feature = (draft.features as JsonObject[])[0] as JsonObject;
		feature.intentRef = "INT-missing";
		const gateResult = await evaluate(draft);

		expect(gateResult.verified).toBe(false);
		expect(
			failedRule(gateResult, "kernel.rule/reference-integrity")?.reasons,
		).toContain("intentRef references missing identity INT-missing");
	});

	test("reference-integrity rejects an unmaterialized confirmation source", async () => {
		const draft = validDraft();
		(draft.decisions as JsonObject[]).push({
			id: "DEC-001",
			statement: "用户确认使用完整范围",
			sourceRefs: ["confirmation/missing/scope"],
		});
		const gateResult = await evaluate(draft);

		expect(gateResult.verified).toBe(false);
		expect(
			failedRule(gateResult, "kernel.rule/reference-integrity")?.reasons,
		).toContain(
			"sourceRefs contains unresolved source confirmation/missing/scope",
		);
	});

	test("traceability does not invent a pass when source data is absent", async () => {
		const draft = validDraft();
		const feature = (draft.features as JsonObject[])[0] as JsonObject;
		const requirement = (feature.requirements as JsonObject[])[0] as JsonObject;
		delete requirement.sourceRefs;
		const gateResult = await evaluate(draft);

		expect(gateResult.verified).toBe(false);
		expect(
			failedRule(gateResult, "kernel.rule/traceability")?.reasons.length,
		).toBeGreaterThan(0);
	});

	test("required-relations checks Context verification criteria", async () => {
		const draft = validDraft();
		(draft.contexts as JsonObject[]).push({
			id: "CTX-001",
			intentRef: "INT-001",
			rules: [
				{
					id: "RULE-C-001",
					statement: "提醒内容应可理解",
					sourceRefs: ["input-intent"],
				},
			],
			verificationCriteria: [],
		});
		const gateResult = await evaluate(draft);

		expect(gateResult.verified).toBe(false);
		expect(
			failedRule(gateResult, "kernel.rule/required-relations")?.reasons,
		).toContain("contexts[0] requires verification-criterion");
	});
});
