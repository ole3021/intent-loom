import path from "node:path";
import {
	AgentCallDefinitionResolver,
	AgentCallExecutor,
	type LlmProvider,
} from "#extensions/agent";
import {
	ExtensionDefinitionRegistry,
	RunDefinitionResolver,
} from "#kernel/definitions";
import { FileRunStore } from "#kernel/persistence";
import { InMemoryDefinitionSource } from "#kernel/resources";
import {
	KernelService,
	RuntimeExecutorRegistry,
	RuntimeHookRegistry,
} from "#kernel/runtime";
import {
	FileSpecificationRepository,
	SpecificationConfirmationExecutor,
	SpecificationPublicationExecutor,
	type SpecificationRepository,
	StaticExtensionDefinitionResolver,
	specificationDefinitionBundle,
} from "#stages/specification";
import { builtInWorkflowRefs, workflowDefinitionBundle } from "#workflows";

export interface IntentLoomRuntimeOptions {
	projectRoot: string;
	providers?: LlmProvider[];
	specificationRepository?: SpecificationRepository;
}

export function createIntentLoomRuntime(options: IntentLoomRuntimeOptions) {
	const source = new InMemoryDefinitionSource(
		workflowDefinitionBundle(),
		specificationDefinitionBundle(),
	);
	const definitionExtensions = new ExtensionDefinitionRegistry()
		.register(new AgentCallDefinitionResolver())
		.register(new StaticExtensionDefinitionResolver("specification.confirm"))
		.register(new StaticExtensionDefinitionResolver("specification.publish"));
	const definitions = new RunDefinitionResolver(source, definitionExtensions);
	const specificationRepository =
		options.specificationRepository ??
		new FileSpecificationRepository(options.projectRoot);
	const executors = new RuntimeExecutorRegistry()
		.register(new AgentCallExecutor(options.providers))
		.register(new SpecificationConfirmationExecutor())
		.register(new SpecificationPublicationExecutor(specificationRepository));
	const storeRoot = path.join(
		options.projectRoot,
		".intent-loom",
		"store",
		"v1",
	);
	const store = new FileRunStore(storeRoot);
	const kernel = new KernelService(
		definitions,
		store,
		executors,
		new RuntimeHookRegistry(),
	);
	return {
		kernel,
		definitions,
		source,
		store,
		specificationRepository,
		workflows: [...builtInWorkflowRefs],
		paths: {
			projectRoot: options.projectRoot,
			storeRoot,
			formalSpecificationRoot: path.join(
				options.projectRoot,
				"intent",
				"specification",
			),
		},
	};
}
