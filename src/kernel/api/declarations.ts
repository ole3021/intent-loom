import type { JsonObject } from "./json.ts";

export type DataReference = string | { from: string; optional: true };
export type DataMapping = Record<string, DataReference>;

export interface ContractDeclaration {
	schema: { ref: string };
}

export interface HookDeclaration {
	uses: string;
	with?: JsonObject;
}

export interface LifecycleHooks {
	before?: HookDeclaration[];
	after?: HookDeclaration[];
	observe?: HookDeclaration[];
}

export interface WorkflowDeclaration {
	schemaVersion: "kernel.workflow/v1";
	id: string;
	description?: string;
	contracts: Record<string, ContractDeclaration>;
	input: { contract: string };
	stages: Array<{
		id: string;
		ref: string;
		input: DataMapping;
	}>;
	output: { contract: string; from: DataMapping };
}

export interface StateDeclaration {
	output?: { contract: string };
	wait?: { input: { contract: string } };
}

export interface StepDeclaration {
	id: string;
	uses: string;
	with?: JsonObject;
	input: { contract: string; from: DataMapping };
	states: Record<string, StateDeclaration>;
	on: Record<string, string>;
	hooks?: LifecycleHooks;
}

export interface StageDeclaration {
	schemaVersion: "kernel.stage/v1";
	id: string;
	description?: string;
	entry: string;
	maxTransitions: number;
	defaults?: Record<string, JsonObject>;
	contracts: Record<string, ContractDeclaration>;
	input: { contract: string };
	output: { contract: string; from: DataMapping };
	steps: StepDeclaration[];
	hooks?: LifecycleHooks;
}

export interface ResourceDocument {
	id: string;
	version: string;
	mediaType: string;
	content: string | JsonObject;
}

export interface ResourceSnapshot extends ResourceDocument {
	digest: string;
}

export interface FixedContract {
	id: string;
	ref: string;
	resourceDigest: string;
	schema: JsonObject;
}

export interface FixedExtensionBinding {
	id: string;
	version: string;
	config: JsonObject;
	resources: ResourceSnapshot[];
}

export interface FixedStageDefinition {
	workflowStageId: string;
	declaration: StageDeclaration;
	contracts: Record<string, FixedContract>;
	executors: Record<string, FixedExtensionBinding>;
	hooks: Record<string, FixedExtensionBinding>;
}

export interface FixedRunDefinition {
	schemaVersion: "kernel.definition/v1";
	id: string;
	digest: string;
	workflow: WorkflowDeclaration;
	workflowContracts: Record<string, FixedContract>;
	stages: FixedStageDefinition[];
	resources: ResourceSnapshot[];
}

export interface DefinitionSource {
	loadWorkflow(ref: string): Promise<WorkflowDeclaration>;
	loadStage(ref: string): Promise<StageDeclaration>;
	loadResource(ref: string): Promise<ResourceDocument>;
	listWorkflows?(): Promise<string[]>;
}

export interface DefinitionResolver {
	resolve(workflowRef: string): Promise<FixedRunDefinition>;
}
