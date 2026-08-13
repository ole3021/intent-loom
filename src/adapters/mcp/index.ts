#!/usr/bin/env bun
import path from "node:path";
import { createInterface } from "node:readline";
import { createIntentLoomRuntime } from "#composition";

interface Request {
	jsonrpc: "2.0";
	id?: string | number;
	method: string;
	params?: Record<string, unknown>;
}

const runtime = createIntentLoomRuntime({
	projectRoot: path.resolve(
		process.env.INTENT_LOOM_PROJECT_ROOT ?? process.cwd(),
	),
});

const tools = [
	{
		name: "intent_start",
		description: "Start a fixed Intent Loom workflow.",
		inputSchema: {
			type: "object",
			required: ["workflowRef", "input", "idempotencyKey"],
			properties: {
				workflowRef: { type: "string" },
				input: {},
				idempotencyKey: { type: "string" },
				metadata: { type: "object" },
			},
		},
	},
	{
		name: "intent_submit",
		description:
			"Submit input to the current pending request and continue the Run.",
		inputSchema: {
			type: "object",
			required: [
				"runId",
				"pendingId",
				"input",
				"expectedRunVersion",
				"idempotencyKey",
			],
			properties: {
				runId: { type: "string" },
				pendingId: { type: "string" },
				input: {},
				expectedRunVersion: { type: "integer" },
				idempotencyKey: { type: "string" },
			},
		},
	},
	{
		name: "intent_status",
		description: "Read a Run without advancing it.",
		inputSchema: {
			type: "object",
			required: ["runId"],
			properties: { runId: { type: "string" } },
		},
	},
	{
		name: "intent_cancel",
		description: "Cancel a non-terminal Run.",
		inputSchema: {
			type: "object",
			required: ["runId", "expectedRunVersion", "idempotencyKey"],
			properties: {
				runId: { type: "string" },
				expectedRunVersion: { type: "integer" },
				idempotencyKey: { type: "string" },
			},
		},
	},
	{
		name: "intent_workflows",
		description: "List built-in workflow references.",
		inputSchema: { type: "object", properties: {} },
	},
] as const;

function write(value: unknown): void {
	process.stdout.write(`${JSON.stringify(value)}\n`);
}

async function callTool(
	name: string,
	input: Record<string, unknown>,
): Promise<unknown> {
	switch (name) {
		case "intent_start":
			return runtime.kernel.start(
				String(input.workflowRef),
				input.input as never,
				String(input.idempotencyKey),
				(input.metadata ?? {}) as never,
			);
		case "intent_submit":
			return runtime.kernel.submit(
				String(input.runId),
				String(input.pendingId),
				input.input as never,
				Number(input.expectedRunVersion),
				String(input.idempotencyKey),
			);
		case "intent_status":
			return runtime.kernel.get(String(input.runId));
		case "intent_cancel":
			return runtime.kernel.cancel(
				String(input.runId),
				Number(input.expectedRunVersion),
				String(input.idempotencyKey),
			);
		case "intent_workflows":
			return runtime.workflows;
		default:
			throw new Error(`Unknown tool: ${name}`);
	}
}

const lines = createInterface({ input: process.stdin, terminal: false });
for await (const line of lines) {
	let request: Request | undefined;
	try {
		request = JSON.parse(line) as Request;
		if (request.method === "notifications/initialized") continue;
		if (request.method === "initialize") {
			write({
				jsonrpc: "2.0",
				id: request.id,
				result: {
					protocolVersion: "2025-06-18",
					capabilities: { tools: {} },
					serverInfo: { name: "intent-loom", version: "0.1.0" },
				},
			});
			continue;
		}
		if (request.method === "tools/list") {
			write({ jsonrpc: "2.0", id: request.id, result: { tools } });
			continue;
		}
		if (request.method === "tools/call") {
			const params = request.params ?? {};
			const result = await callTool(
				String(params.name),
				(params.arguments ?? {}) as Record<string, unknown>,
			);
			const structuredContent =
				result !== null && typeof result === "object" && !Array.isArray(result)
					? result
					: { value: result };
			write({
				jsonrpc: "2.0",
				id: request.id,
				result: {
					content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
					structuredContent,
				},
			});
			continue;
		}
		write({
			jsonrpc: "2.0",
			id: request.id,
			error: { code: -32601, message: "Method not found" },
		});
	} catch (error) {
		write({
			jsonrpc: "2.0",
			id: request?.id ?? null,
			error: {
				code: -32000,
				message: error instanceof Error ? error.message : "Unknown error",
			},
		});
	}
}
