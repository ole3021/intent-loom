import { expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type {
	Executor,
	ExecutorContext,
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
import { FileRunStore } from "#kernel/persistence";
import { InMemoryDefinitionSource } from "#kernel/resources";
import { KernelService, RuntimeExecutorRegistry } from "#kernel/runtime";

class EchoExtension implements ExtensionDefinitionResolver, Executor {
	readonly id = "test.echo";
	readonly version = "1.0.0";

	async fix(config: JsonObject): Promise<FixedExtensionBinding> {
		return { id: this.id, version: this.version, config, resources: [] };
	}

	async execute(context: ExecutorContext) {
		return {
			kind: "completed" as const,
			state: "complete",
			output: context.input,
		};
	}
}

test("executes Workflow Stages strictly in array order and persists a fixed Definition", async () => {
	const workflow: WorkflowDeclaration = {
		schemaVersion: "kernel.workflow/v1",
		id: "pipeline",
		contracts: {
			input: { schema: { ref: "schema/value#/$defs/Value" } },
			output: { schema: { ref: "schema/value#/$defs/Value" } },
		},
		input: { contract: "input" },
		stages: [
			{
				id: "first",
				ref: "stage/echo",
				input: { value: "$workflow.input.value" },
			},
			{
				id: "second",
				ref: "stage/echo",
				input: { value: "$stages.first.output.value" },
			},
		],
		output: {
			contract: "output",
			from: { value: "$stages.second.output.value" },
		},
	};
	const stage: StageDeclaration = {
		schemaVersion: "kernel.stage/v1",
		id: "echo",
		entry: "echo",
		maxTransitions: 5,
		contracts: {
			input: { schema: { ref: "schema/value#/$defs/Value" } },
			output: { schema: { ref: "schema/value#/$defs/Value" } },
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
		$id: "urn:test:value",
		$defs: {
			Value: {
				type: "object",
				additionalProperties: false,
				required: ["value"],
				properties: { value: { type: "string" } },
			},
		},
	};
	const source = new InMemoryDefinitionSource({
		workflows: { "workflow/pipeline": workflow },
		stages: { "stage/echo": stage },
		resources: {
			"schema/value": {
				id: "schema/value",
				version: "1",
				mediaType: "application/schema+json",
				content: schema,
			},
		},
	});
	const extension = new EchoExtension();
	const definitions = new RunDefinitionResolver(
		source,
		new ExtensionDefinitionRegistry().register(extension),
	);
	const root = await mkdtemp(path.join(tmpdir(), "intent-loom-runtime-"));
	const store = new FileRunStore(root);
	const kernel = new KernelService(
		definitions,
		store,
		new RuntimeExecutorRegistry().register(extension),
	);
	const result = await kernel.start(
		"workflow/pipeline",
		{ value: "kept" },
		"start-pipeline",
	);
	expect(result.status).toBe("completed");
	expect(result.workflowOutput).toEqual({ value: "kept" });
	const projection = JSON.parse(
		await readFile(
			path.join(root, "runs", result.id, "projection.json"),
			"utf8",
		),
	);
	expect(projection.stageIndex).toBe(1);
	const definition = JSON.parse(
		await readFile(
			path.join(
				root,
				"definitions",
				result.definitionDigest,
				"definition.json",
			),
			"utf8",
		),
	);
	expect(definition.stages).toHaveLength(2);
});
