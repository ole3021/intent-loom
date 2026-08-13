import {
	type DefinitionSource,
	KernelError,
	type ResourceDocument,
	type StageDeclaration,
	type WorkflowDeclaration,
} from "#kernel/api";

export interface DefinitionBundle {
	workflows?: Record<string, WorkflowDeclaration>;
	stages?: Record<string, StageDeclaration>;
	resources?: Record<string, ResourceDocument>;
}

export class InMemoryDefinitionSource implements DefinitionSource {
	private readonly workflows = new Map<string, WorkflowDeclaration>();
	private readonly stages = new Map<string, StageDeclaration>();
	private readonly resources = new Map<string, ResourceDocument>();

	constructor(...bundles: DefinitionBundle[]) {
		for (const bundle of bundles) this.add(bundle);
	}

	add(bundle: DefinitionBundle): this {
		for (const [id, value] of Object.entries(bundle.workflows ?? {})) {
			this.assertNew(this.workflows, id);
			this.workflows.set(id, value);
		}
		for (const [id, value] of Object.entries(bundle.stages ?? {})) {
			this.assertNew(this.stages, id);
			this.stages.set(id, value);
		}
		for (const [id, value] of Object.entries(bundle.resources ?? {})) {
			this.assertNew(this.resources, id);
			this.resources.set(id, value);
		}
		return this;
	}

	async loadWorkflow(ref: string): Promise<WorkflowDeclaration> {
		const value = this.workflows.get(ref);
		if (!value) throw new KernelError("WORKFLOW_NOT_FOUND", ref);
		return structuredClone(value);
	}

	async loadStage(ref: string): Promise<StageDeclaration> {
		const value = this.stages.get(ref);
		if (!value) throw new KernelError("STAGE_NOT_FOUND", ref);
		return structuredClone(value);
	}

	async loadResource(ref: string): Promise<ResourceDocument> {
		const value = this.resources.get(ref);
		if (!value) throw new KernelError("RESOURCE_NOT_FOUND", ref);
		return structuredClone(value);
	}

	async listWorkflows(): Promise<string[]> {
		return [...this.workflows.keys()].sort();
	}

	private assertNew<T>(catalog: Map<string, T>, id: string): void {
		if (catalog.has(id)) throw new KernelError("DUPLICATE_RESOURCE", id);
	}
}
