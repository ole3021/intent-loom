import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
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

class FailOnce implements ExtensionDefinitionResolver, Executor {
	readonly id = "test.fail-once";
	readonly version = "1.0.0";
	private calls = 0;
	async fix(config: JsonObject): Promise<FixedExtensionBinding> {
		return { id: this.id, version: this.version, config, resources: [] };
	}
	async execute(_context: ExecutorContext) {
		this.calls += 1;
		return this.calls === 1
			? {
					kind: "failed" as const,
					error: { code: "TRANSIENT", message: "retry me" },
				}
			: {
					kind: "completed" as const,
					state: "complete",
					output: { value: "done" },
				};
	}
}

test("retries only through the explicit retry operation and commits on success", async () => {
	const contracts = {
		input: { schema: { ref: "schema/retry#/$defs/Value" } },
		output: { schema: { ref: "schema/retry#/$defs/Value" } },
	};
	const workflow: WorkflowDeclaration = {
		schemaVersion: "kernel.workflow/v1",
		id: "retry",
		contracts,
		input: { contract: "input" },
		stages: [
			{
				id: "retry",
				ref: "stage/retry",
				input: { value: "$workflow.input.value" },
			},
		],
		output: {
			contract: "output",
			from: { value: "$stages.retry.output.value" },
		},
	};
	const stage: StageDeclaration = {
		schemaVersion: "kernel.stage/v1",
		id: "retry",
		entry: "work",
		maxTransitions: 3,
		contracts,
		input: { contract: "input" },
		output: { contract: "output", from: { value: "$steps.work.output.value" } },
		steps: [
			{
				id: "work",
				uses: "test.fail-once",
				retryable: true,
				with: {},
				input: { contract: "input", from: { value: "$stage.input.value" } },
				states: { complete: { output: { contract: "output" } } },
				on: { complete: "$complete", failed: "$failed" },
			},
		],
	};
	const source = new InMemoryDefinitionSource({
		workflows: { "workflow/retry": workflow },
		stages: { "stage/retry": stage },
		resources: {
			"schema/retry": {
				id: "schema/retry",
				version: "1",
				mediaType: "application/schema+json",
				content: {
					$defs: {
						Value: {
							type: "object",
							required: ["value"],
							properties: { value: { type: "string" } },
							additionalProperties: false,
						},
					},
				},
			},
		},
	});
	const extension = new FailOnce();
	const root = await mkdtemp(path.join(tmpdir(), "intent-loom-retry-"));
	const kernel = new KernelService(
		new RunDefinitionResolver(
			source,
			new ExtensionDefinitionRegistry().register(extension),
		),
		new FileRunStore(root),
		new RuntimeExecutorRegistry().register(extension),
	);
	const failed = await kernel.start(
		"workflow/retry",
		{ value: "start" },
		"start",
	);
	expect(failed.status).toBe("failed");
	const completed = await kernel.retryStep(
		failed.id,
		"work",
		failed.runVersion,
		"retry",
	);
	expect(completed.status).toBe("completed");
	expect(completed.committedStageIds).toEqual(["retry"]);
});
