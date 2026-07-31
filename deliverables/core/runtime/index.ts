import { fileURLToPath } from "node:url";
import type { KernelOptions } from "../../../kernel/runtime/kernel.ts";
import { Kernel } from "../../../kernel/runtime/kernel.ts";

export const definitionRoot = fileURLToPath(
	new URL("./resources/", import.meta.url),
);

/** Creates a Kernel that reads Core-packaged declarations and writes into a target project. */
export function createRuntime(
	projectRoot: string,
	options: KernelOptions = {},
): Kernel {
	return new Kernel(projectRoot, {
		...options,
		definitionRoot: options.definitionRoot ?? definitionRoot,
	});
}

export type { KernelOptions };
export { Kernel };
