import type {
	FixedExtensionBinding,
	ResourceDocument,
	StateDeclaration,
} from "./declarations.ts";
import type { JsonObject, JsonValue } from "./json.ts";
import type { RunEvent } from "./runtime.ts";

export interface ExtensionResourceLoader {
	load(ref: string): Promise<ResourceDocument>;
}

export interface ExtensionDefinitionResolver {
	readonly id: string;
	readonly version: string;
	fix(
		config: JsonObject,
		resources: ExtensionResourceLoader,
	): Promise<FixedExtensionBinding>;
}

export interface ExecutorContext {
	runId: string;
	workflowId: string;
	stageId: string;
	stepId: string;
	definitionDigest: string;
	input: JsonValue;
	metadata: JsonObject;
	binding: FixedExtensionBinding;
	states: Record<
		string,
		{ declaration: StateDeclaration; schema?: JsonObject }
	>;
}

export type ExecutorSignal =
	| { kind: "completed"; state: string; output?: JsonValue }
	| {
			kind: "suspended";
			request: JsonValue;
			inputSchema: JsonObject;
			resumeToken: string;
	  }
	| { kind: "failed"; error: { code: string; message: string } };

export interface Executor {
	readonly id: string;
	readonly version: string;
	execute(context: ExecutorContext): Promise<ExecutorSignal>;
	resume?(
		context: ExecutorContext,
		resumeToken: string,
		input: JsonValue,
	): Promise<ExecutorSignal>;
	cancel?(context: ExecutorContext, resumeToken?: string): Promise<void>;
}

export interface HookContext {
	runId: string;
	stageId: string;
	stepId?: string;
	metadata: JsonObject;
	binding: FixedExtensionBinding;
}

export interface Hook {
	readonly id: string;
	readonly version: string;
	before?(value: JsonValue, context: HookContext): Promise<JsonValue>;
	after?(value: JsonValue, context: HookContext): Promise<JsonValue>;
	observe?(event: RunEvent, context: HookContext): Promise<void>;
}

export interface ExecutorRegistry {
	get(id: string, version: string): Executor | undefined;
}

export interface HookRegistry {
	get(id: string, version: string): Hook | undefined;
}
