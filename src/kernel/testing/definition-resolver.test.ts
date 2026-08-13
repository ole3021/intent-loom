import { describe, expect, test } from "bun:test";
import type {
	ExtensionDefinitionResolver,
	FixedExtensionBinding,
	JsonObject,
	StageDeclaration,
	WorkflowDeclaration,
} from "#kernel/api";
import {
	ExtensionDefinitionRegistry,
	RunDefinitionResolver,
} from "#kernel/definitions";
import { InMemoryDefinitionSource } from "#kernel/resources";

class EchoDefinition implements ExtensionDefinitionResolver {
	readonly id = "test.echo";
	readonly version = "1.0.0";

	async fix(config: JsonObject): Promise<FixedExtensionBinding> {
		return { id: this.id, version: this.version, config, resources: [] };
	}
}

const workflow: WorkflowDeclaration = {
	schemaVersion: "kernel.workflow/v1",
	id: "two-stage",
	contracts: {
		input: { schema: { ref: "schema/common#/$defs/Input" } },
		output: { schema: { ref: "schema/common#/$defs/Output" } },
	},
	input: { contract: "input" },
	stages: [
		{ id: "one", ref: "stage/echo", input: { value: "$workflow.input.value" } },
		{
			id: "two",
			ref: "stage/echo",
			input: { value: "$stages.one.output.value" },
		},
	],
	output: { contract: "output", from: { value: "$stages.two.output.value" } },
};

const stage: StageDeclaration = {
	schemaVersion: "kernel.stage/v1",
	id: "echo",
	entry: "echo",
	maxTransitions: 3,
	contracts: {
		input: { schema: { ref: "schema/common#/$defs/Input" } },
		output: { schema: { ref: "schema/common#/$defs/Output" } },
	},
	input: { contract: "input" },
	output: { contract: "output", from: { value: "$steps.echo.output.value" } },
	steps: [
		{
			id: "echo",
			uses: "test.echo",
			with: {},
			input: { contract: "input", from: { value: "$stage.input.value" } },
			states: { complete: { output: { contract: "output" } } },
			on: { complete: "$complete", failed: "$failed" },
		},
	],
};

const schema = {
	$schema: "https://json-schema.org/draft/2020-12/schema",
	$id: "urn:test:common",
	$defs: {
		Input: {
			type: "object",
			additionalProperties: false,
			required: ["value"],
			properties: { value: { type: "string" } },
		},
		Output: {
			type: "object",
			additionalProperties: false,
			required: ["value"],
			properties: { value: { type: "string" } },
		},
	},
};

describe("RunDefinitionResolver", () => {
	test("fixes an ordered multi-Stage workflow and all contract resources", async () => {
		const source = new InMemoryDefinitionSource({
			workflows: { "workflow/two-stage": workflow },
			stages: { "stage/echo": stage },
			resources: {
				"schema/common": {
					id: "schema/common",
					version: "1.0.0",
					mediaType: "application/schema+json",
					content: schema,
				},
			},
		});
		const resolver = new RunDefinitionResolver(
			source,
			new ExtensionDefinitionRegistry().register(new EchoDefinition()),
		);
		const fixed = await resolver.resolve("workflow/two-stage");
		expect(fixed.stages.map((item) => item.workflowStageId)).toEqual([
			"one",
			"two",
		]);
		expect(fixed.resources).toHaveLength(1);
		expect(fixed.digest).toHaveLength(64);
	});

	test("rejects a business State routed to the failure terminal", async () => {
		const invalid = structuredClone(stage);
		const firstStep = invalid.steps[0];
		if (!firstStep) throw new Error("Fixture has no Step.");
		firstStep.on.complete = "$failed";
		const source = new InMemoryDefinitionSource({
			workflows: { "workflow/two-stage": workflow },
			stages: { "stage/echo": invalid },
			resources: {
				"schema/common": {
					id: "schema/common",
					version: "1",
					mediaType: "application/schema+json",
					content: schema,
				},
			},
		});
		await expect(
			new RunDefinitionResolver(
				source,
				new ExtensionDefinitionRegistry().register(new EchoDefinition()),
			).resolve("workflow/two-stage"),
		).rejects.toMatchObject({ code: "BUSINESS_STATE_TO_FAILED" });
	});
});
