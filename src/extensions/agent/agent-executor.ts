import { z } from "zod";
import {
	cloneJson,
	type Executor,
	type ExecutorContext,
	type ExecutorSignal,
	type ExtensionDefinitionResolver,
	type ExtensionResourceLoader,
	type FixedExtensionBinding,
	type JsonObject,
	type JsonValue,
	KernelError,
	type ResourceSnapshot,
	sha256,
} from "#kernel/api";

const configSchema = z
	.object({
		agent: z.string().min(1),
		skills: z.array(z.string().min(1)).default([]),
		backend: z.string().min(1).default("host"),
		capabilities: z.array(z.string()).default([]),
		tools: z.array(z.string()).default([]),
	})
	.strict();

interface AgentConfig {
	agent: string;
	skills: string[];
	backend: string;
	capabilities: string[];
	tools: string[];
}

export interface AgentWorkRequest extends JsonObject {
	schemaVersion: "agent.work/v1";
	agent: JsonObject;
	skills: JsonObject[];
	input: JsonValue;
	allowedStates: string[];
	stateSchemas: JsonObject;
	capabilities: string[];
	tools: string[];
}

export interface AgentWorkResult {
	state: string;
	output?: JsonValue;
}

export interface LlmProvider {
	readonly id: string;
	execute(request: AgentWorkRequest): Promise<AgentWorkResult>;
}

function snapshot(
	resource: Awaited<ReturnType<ExtensionResourceLoader["load"]>>,
): ResourceSnapshot {
	return {
		...resource,
		digest: sha256(
			typeof resource.content === "string"
				? resource.content
				: resource.content,
		),
	};
}

export class AgentCallDefinitionResolver
	implements ExtensionDefinitionResolver
{
	readonly id = "agent.call";
	readonly version = "1.0.0";

	async fix(
		configValue: JsonObject,
		loader: ExtensionResourceLoader,
	): Promise<FixedExtensionBinding> {
		const config = configSchema.parse(configValue) as AgentConfig;
		const resources = [
			snapshot(await loader.load(config.agent)),
			...(await Promise.all(
				config.skills.map(async (skill) => snapshot(await loader.load(skill))),
			)),
		];
		return {
			id: this.id,
			version: this.version,
			config: config as unknown as JsonObject,
			resources,
		};
	}
}

export class AgentCallExecutor implements Executor {
	readonly id = "agent.call";
	readonly version = "1.0.0";
	private readonly providers = new Map<string, LlmProvider>();

	constructor(providers: LlmProvider[] = []) {
		for (const provider of providers) this.providers.set(provider.id, provider);
	}

	async execute(context: ExecutorContext): Promise<ExecutorSignal> {
		const config = configSchema.parse(context.binding.config) as AgentConfig;
		const request = this.request(context, config);
		if (config.backend === "host") {
			return {
				kind: "suspended",
				request,
				inputSchema: {
					$schema: "https://json-schema.org/draft/2020-12/schema",
					type: "object",
					additionalProperties: false,
					required: ["state"],
					properties: {
						state: { enum: Object.keys(context.states) },
						output: {},
					},
				},
				resumeToken: `agent:${context.runId}:${context.stageId}:${context.stepId}:${sha256(context.input)}`,
			};
		}
		const provider = this.providers.get(config.backend);
		if (!provider)
			return {
				kind: "failed",
				error: { code: "LLM_PROVIDER_UNAVAILABLE", message: config.backend },
			};
		return this.completed(await provider.execute(request), context);
	}

	async resume(
		context: ExecutorContext,
		_resumeToken: string,
		input: JsonValue,
	): Promise<ExecutorSignal> {
		if (input === null || Array.isArray(input) || typeof input !== "object") {
			throw new KernelError(
				"AGENT_RESULT_INVALID",
				"Agent result must be an object.",
			);
		}
		return this.completed(input as unknown as AgentWorkResult, context);
	}

	private completed(
		result: AgentWorkResult,
		context: ExecutorContext,
	): ExecutorSignal {
		if (typeof result.state !== "string" || !(result.state in context.states)) {
			return {
				kind: "failed",
				error: { code: "UNKNOWN_STEP_STATE", message: String(result.state) },
			};
		}
		return {
			kind: "completed",
			state: result.state,
			output:
				result.output === undefined ? undefined : cloneJson(result.output),
		};
	}

	private request(
		context: ExecutorContext,
		config: AgentConfig,
	): AgentWorkRequest {
		const [agent, ...skills] = context.binding.resources;
		if (!agent) throw new KernelError("AGENT_RESOURCE_MISSING", config.agent);
		return {
			schemaVersion: "agent.work/v1",
			agent: {
				id: agent.id,
				version: agent.version,
				digest: agent.digest,
				instructions: agent.content,
			},
			skills: skills.map((skill) => ({
				id: skill.id,
				version: skill.version,
				digest: skill.digest,
				instructions: skill.content,
			})),
			input: cloneJson(context.input),
			allowedStates: Object.keys(context.states),
			stateSchemas: Object.fromEntries(
				Object.entries(context.states).map(([state, value]) => [
					state,
					value.schema ?? null,
				]),
			) as JsonObject,
			capabilities: config.capabilities,
			tools: config.tools,
		};
	}
}
