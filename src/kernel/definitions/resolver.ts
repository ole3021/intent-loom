import {
	type ContractDeclaration,
	cloneJson,
	type DefinitionResolver,
	type DefinitionSource,
	type FixedContract,
	type FixedExtensionBinding,
	type FixedRunDefinition,
	type FixedStageDefinition,
	type JsonObject,
	type JsonValue,
	KernelError,
	type LifecycleHooks,
	type ResourceSnapshot,
	type StageDeclaration,
	sha256,
} from "#kernel/api";
import { ExtensionDefinitionRegistry } from "./extensions.ts";
import { parseStage, parseWorkflow } from "./schemas.ts";

function asJson(value: unknown): JsonValue {
	return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function splitRef(ref: string): [string, string | undefined] {
	const index = ref.indexOf("#");
	return index < 0
		? [ref, undefined]
		: [ref.slice(0, index), ref.slice(index + 1)];
}

function pointer(value: JsonValue, fragment?: string): JsonValue {
	if (!fragment || fragment === "") return value;
	if (!fragment.startsWith("/")) {
		throw new KernelError("INVALID_SCHEMA_POINTER", fragment);
	}
	let current: JsonValue | undefined = value;
	for (const encoded of fragment.slice(1).split("/")) {
		const part = encoded.replaceAll("~1", "/").replaceAll("~0", "~");
		if (Array.isArray(current)) current = current[Number(part)];
		else if (current !== null && typeof current === "object")
			current = current[part];
		else current = undefined;
		if (current === undefined) {
			throw new KernelError("SCHEMA_POINTER_NOT_FOUND", fragment);
		}
	}
	return current;
}

function assertContract(
	contracts: Record<string, unknown>,
	id: string,
	context: string,
): void {
	if (!(id in contracts)) {
		throw new KernelError("CONTRACT_NOT_FOUND", `${context}: ${id}`);
	}
}

function hookEntries(hooks?: LifecycleHooks): Array<{
	phase: "before" | "after" | "observe";
	index: number;
	id: string;
	config: JsonObject;
}> {
	if (!hooks) return [];
	return (["before", "after", "observe"] as const).flatMap((phase) =>
		(hooks[phase] ?? []).map((hook, index) => ({
			phase,
			index,
			id: hook.uses,
			config: hook.with ?? {},
		})),
	);
}

export class RunDefinitionResolver implements DefinitionResolver {
	constructor(
		private readonly source: DefinitionSource,
		private readonly executors: ExtensionDefinitionRegistry,
		private readonly hooks = new ExtensionDefinitionRegistry(),
	) {}

	async resolve(workflowRef: string): Promise<FixedRunDefinition> {
		const workflow = parseWorkflow(await this.source.loadWorkflow(workflowRef));
		this.assertUnique(
			workflow.stages.map((stage) => stage.id),
			"Workflow Stage",
		);
		const snapshots = new Map<string, ResourceSnapshot>();
		const workflowContracts = await this.fixContracts(
			workflow.contracts,
			snapshots,
		);
		assertContract(
			workflowContracts,
			workflow.input.contract,
			"workflow.input",
		);
		assertContract(
			workflowContracts,
			workflow.output.contract,
			"workflow.output",
		);

		const stages: FixedStageDefinition[] = [];
		for (const workflowStage of workflow.stages) {
			const declaration = parseStage(
				await this.source.loadStage(workflowStage.ref),
			);
			this.validateStage(declaration);
			const contracts = await this.fixContracts(
				declaration.contracts,
				snapshots,
			);
			assertContract(
				contracts,
				declaration.input.contract,
				`${declaration.id}.input`,
			);
			assertContract(
				contracts,
				declaration.output.contract,
				`${declaration.id}.output`,
			);
			const executorBindings: Record<string, FixedExtensionBinding> = {};
			const hookBindings: Record<string, FixedExtensionBinding> = {};
			for (const hook of hookEntries(declaration.hooks)) {
				const key = `stage:${hook.phase}:${hook.index}`;
				const fixed = await this.hooks
					.get(hook.id)
					.fix(hook.config, { load: (ref) => this.source.loadResource(ref) });
				hookBindings[key] = fixed;
				for (const resource of fixed.resources)
					snapshots.set(resource.digest, resource);
			}
			for (const step of declaration.steps) {
				const defaults = declaration.defaults?.[step.uses] ?? {};
				const config = { ...defaults, ...(step.with ?? {}) } as JsonObject;
				const binding = await this.executors
					.get(step.uses)
					.fix(config, { load: (ref) => this.source.loadResource(ref) });
				executorBindings[step.id] = binding;
				for (const resource of binding.resources)
					snapshots.set(resource.digest, resource);
				for (const hook of hookEntries(step.hooks)) {
					const key = `step:${step.id}:${hook.phase}:${hook.index}`;
					const fixed = await this.hooks
						.get(hook.id)
						.fix(hook.config, { load: (ref) => this.source.loadResource(ref) });
					hookBindings[key] = fixed;
					for (const resource of fixed.resources)
						snapshots.set(resource.digest, resource);
				}
			}
			stages.push({
				workflowStageId: workflowStage.id,
				declaration,
				contracts,
				executors: executorBindings,
				hooks: hookBindings,
			});
		}

		const payload = {
			schemaVersion: "kernel.definition/v1" as const,
			id: workflow.id,
			workflow,
			workflowContracts,
			stages,
			resources: [...snapshots.values()].sort((a, b) =>
				a.id.localeCompare(b.id),
			),
		};
		const digest = sha256(asJson(payload));
		return { ...payload, id: `${workflow.id}@${digest}`, digest };
	}

	private async fixContracts(
		declarations: Record<string, ContractDeclaration>,
		snapshots: Map<string, ResourceSnapshot>,
	): Promise<Record<string, FixedContract>> {
		const result: Record<string, FixedContract> = {};
		for (const [id, declaration] of Object.entries(declarations)) {
			const [resourceRef, fragment] = splitRef(declaration.schema.ref);
			const document = await this.source.loadResource(resourceRef);
			if (typeof document.content === "string") {
				throw new KernelError("SCHEMA_RESOURCE_NOT_JSON", resourceRef);
			}
			const digest = sha256(document.content);
			const snapshot: ResourceSnapshot = { ...document, digest };
			snapshots.set(digest, snapshot);
			const schema = pointer(document.content, fragment);
			if (
				schema === null ||
				Array.isArray(schema) ||
				typeof schema !== "object"
			) {
				throw new KernelError(
					"SCHEMA_FRAGMENT_NOT_OBJECT",
					declaration.schema.ref,
				);
			}
			result[id] = {
				id,
				ref: declaration.schema.ref,
				resourceDigest: digest,
				schema: cloneJson(schema),
			};
		}
		return result;
	}

	private validateStage(stage: StageDeclaration): void {
		this.assertUnique(
			stage.steps.map((step) => step.id),
			`${stage.id} Step`,
		);
		const stepIds = new Set(stage.steps.map((step) => step.id));
		if (!stepIds.has(stage.entry))
			throw new KernelError("ENTRY_NOT_FOUND", stage.entry);
		const edges = new Map<string, string[]>();
		for (const step of stage.steps) {
			assertContract(stage.contracts, step.input.contract, `${step.id}.input`);
			if ("failed" in step.states) {
				throw new KernelError("FAILED_STATE_IS_IMPLICIT", step.id);
			}
			if (step.on.failed !== "$failed") {
				throw new KernelError("INVALID_FAILED_ROUTE", step.id);
			}
			const declaredStates = Object.keys(step.states).sort();
			const routedStates = Object.keys(step.on)
				.filter((state) => state !== "failed")
				.sort();
			if (JSON.stringify(declaredStates) !== JSON.stringify(routedStates)) {
				throw new KernelError("STATE_ROUTE_MISMATCH", step.id);
			}
			const targets: string[] = [];
			for (const [stateName, state] of Object.entries(step.states)) {
				if (state.output)
					assertContract(
						stage.contracts,
						state.output.contract,
						`${step.id}.${stateName}`,
					);
				if (state.wait) {
					if (stateName === "complete")
						throw new KernelError("COMPLETE_CANNOT_WAIT", step.id);
					assertContract(
						stage.contracts,
						state.wait.input.contract,
						`${step.id}.${stateName}.wait`,
					);
				}
				const target = step.on[stateName];
				if (target === "$failed")
					throw new KernelError(
						"BUSINESS_STATE_TO_FAILED",
						`${step.id}.${stateName}`,
					);
				if (target !== "$complete" && !stepIds.has(target ?? "")) {
					throw new KernelError(
						"ROUTE_TARGET_NOT_FOUND",
						`${step.id}.${stateName}: ${target}`,
					);
				}
				if (target) targets.push(target);
			}
			edges.set(step.id, targets);
		}
		const visited = new Set<string>();
		const queue = [stage.entry];
		let completes = false;
		while (queue.length > 0) {
			const current = queue.shift();
			if (!current || visited.has(current)) continue;
			visited.add(current);
			for (const target of edges.get(current) ?? []) {
				if (target === "$complete") completes = true;
				else queue.push(target);
			}
		}
		if (visited.size !== stepIds.size)
			throw new KernelError("UNREACHABLE_STEP", stage.id);
		if (!completes) throw new KernelError("COMPLETE_NOT_REACHABLE", stage.id);
	}

	private assertUnique(values: string[], label: string): void {
		if (new Set(values).size !== values.length) {
			throw new KernelError("DUPLICATE_ID", label);
		}
	}
}
