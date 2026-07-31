#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";
import { IntentService } from "../deliverables/core/runtime/intent-service.ts";
import type { InteractionResponse, JsonObject } from "../kernel/index.ts";

function toolResult(value: JsonObject) {
	return {
		content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
		structuredContent: value,
	};
}

function toolError(error: unknown) {
	const message = error instanceof Error ? error.message : String(error);
	return {
		isError: true,
		content: [{ type: "text" as const, text: message }],
	};
}

const service = new IntentService(process.cwd());
const server = new McpServer({
	name: "intent-loom",
	version: "0.0.0",
});

server.registerTool(
	"start",
	{
		title: "Start Intent Loom Run",
		description:
			"Starts a declared Intent Loom operation and returns the next host request.",
		inputSchema: {
			operation: z.string().min(1),
			intent: z.string().min(1),
		},
	},
	async ({ operation, intent }) => {
		try {
			return toolResult(await service.start(operation, intent));
		} catch (error) {
			return toolError(error);
		}
	},
);

server.registerTool(
	"submit_agent",
	{
		title: "Submit Agent Work",
		description:
			"Submits an intent-loom.agent-output/v1 envelope with named artifacts and/or a Result.",
		inputSchema: {
			runId: z.string().min(1),
			stepId: z.string().min(1),
			output: z
				.object({
					artifacts: z
						.record(z.string().min(1), z.record(z.string(), z.unknown()))
						.optional(),
					result: z.record(z.string(), z.unknown()).optional(),
					interaction: z
						.object({
							id: z.string().min(1),
							title: z.string().min(1).optional(),
							questions: z.array(z.unknown()).min(1),
						})
						.optional(),
				})
				.strict()
				.refine(
					(output) =>
						output.artifacts !== undefined ||
						output.result !== undefined ||
						output.interaction !== undefined,
					"Agent output must contain artifacts, result, or interaction",
				),
		},
	},
	async ({ runId, stepId, output }) => {
		try {
			return toolResult(
				await service.submitAgent(runId, stepId, output as JsonObject),
			);
		} catch (error) {
			return toolError(error);
		}
	},
);

server.registerTool(
	"respond",
	{
		title: "Respond to Intent Loom Interaction",
		description:
			"Submits explicit user answers for a pending Interaction and returns the next host request.",
		inputSchema: {
			runId: z.string().min(1),
			response: z.object({
				requestId: z.string().min(1),
				answers: z.record(z.string(), z.unknown()),
			}),
		},
	},
	async ({ runId, response }) => {
		try {
			return toolResult(
				await service.respond(runId, response as InteractionResponse),
			);
		} catch (error) {
			return toolError(error);
		}
	},
);

server.registerTool(
	"status",
	{
		title: "Read Intent Loom Run Status",
		description:
			"Returns the current pending host request or terminal Run result.",
		inputSchema: { runId: z.string().min(1) },
	},
	async ({ runId }) => {
		try {
			return toolResult(await service.status(runId));
		} catch (error) {
			return toolError(error);
		}
	},
);

await server.connect(new StdioServerTransport());
