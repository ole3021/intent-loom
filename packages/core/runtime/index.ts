import { fileURLToPath } from "node:url";
import { createDefaultBaseMergeContractRegistry } from "../../../kernel/base/merge-contracts.ts";
import type { KernelOptions } from "../../../kernel/runtime/kernel.ts";
import { Kernel } from "../../../kernel/runtime/kernel.ts";
import { specificationCurrentSnapshotMergeContract } from "./stages/specification.ts";

export const definitionRoot = fileURLToPath(
	new URL("./resources/", import.meta.url),
);

/** Creates a Kernel that reads Core-packaged declarations and writes into a target project. */
export function createRuntime(
	projectRoot: string,
	options: KernelOptions = {},
): Kernel {
	const baseMergeContracts = new Map(
		options.baseMergeContracts ?? createDefaultBaseMergeContractRegistry(),
	);
	baseMergeContracts.set(
		specificationCurrentSnapshotMergeContract.ref,
		specificationCurrentSnapshotMergeContract,
	);
	return new Kernel(projectRoot, {
		...options,
		baseMergeContracts,
		definitionRoot: options.definitionRoot ?? definitionRoot,
	});
}

export * from "./stages/specification.ts";
export type { KernelOptions };
export { Kernel };
