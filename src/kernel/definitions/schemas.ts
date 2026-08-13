import { z } from "zod";
import type { StageDeclaration, WorkflowDeclaration } from "#kernel/api";

const reference = z.union([
	z.string().regex(/^\$(workflow|stage|steps|stages|transition|run)\./),
	z
		.object({
			from: z
				.string()
				.regex(/^\$(workflow|stage|steps|stages|transition|run)\./),
			optional: z.literal(true),
		})
		.strict(),
]);

const mapping = z.record(z.string(), reference);
const contract = z
	.object({ schema: z.object({ ref: z.string() }).strict() })
	.strict();
const hook = z
	.object({
		uses: z.string().min(1),
		with: z.record(z.string(), z.json()).optional(),
	})
	.strict();
const hooks = z
	.object({
		before: z.array(hook).optional(),
		after: z.array(hook).optional(),
		observe: z.array(hook).optional(),
	})
	.strict();

const state = z
	.object({
		output: z.object({ contract: z.string() }).strict().optional(),
		wait: z
			.object({ input: z.object({ contract: z.string() }).strict() })
			.strict()
			.optional(),
	})
	.strict();

const step = z
	.object({
		id: z.string().min(1),
		uses: z.string().min(1),
		with: z.record(z.string(), z.json()).optional(),
		input: z.object({ contract: z.string(), from: mapping }).strict(),
		states: z.record(z.string(), state),
		on: z.record(z.string(), z.string()),
		hooks: hooks.optional(),
	})
	.strict();

const stage = z
	.object({
		schemaVersion: z.literal("kernel.stage/v1"),
		id: z.string().min(1),
		description: z.string().optional(),
		entry: z.string().min(1),
		maxTransitions: z.number().int().positive(),
		defaults: z.record(z.string(), z.record(z.string(), z.json())).optional(),
		contracts: z.record(z.string(), contract),
		input: z.object({ contract: z.string() }).strict(),
		output: z.object({ contract: z.string(), from: mapping }).strict(),
		steps: z.array(step).min(1),
		hooks: hooks.optional(),
	})
	.strict();

const workflow = z
	.object({
		schemaVersion: z.literal("kernel.workflow/v1"),
		id: z.string().min(1),
		description: z.string().optional(),
		contracts: z.record(z.string(), contract),
		input: z.object({ contract: z.string() }).strict(),
		stages: z
			.array(
				z
					.object({ id: z.string().min(1), ref: z.string(), input: mapping })
					.strict(),
			)
			.min(1),
		output: z.object({ contract: z.string(), from: mapping }).strict(),
	})
	.strict();

export function parseWorkflow(value: unknown): WorkflowDeclaration {
	return workflow.parse(value) as WorkflowDeclaration;
}

export function parseStage(value: unknown): StageDeclaration {
	return stage.parse(value) as StageDeclaration;
}
