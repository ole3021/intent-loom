import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const repositoryRoot = join(import.meta.dir, "..", "..");

/** Creates an isolated declaration root for the single-stage Kernel MVP. */
export async function createSpecificationMvpDefinitionRoot(): Promise<string> {
	const root = await mkdtemp(join(tmpdir(), "intent-loom-kernel-"));

	for (const directory of ["workflows", "agents", "skills", "commands"]) {
		await cp(join(repositoryRoot, directory), join(root, directory), {
			recursive: true,
		});
	}

	await cp(
		join(
			repositoryRoot,
			"kernel",
			"testing",
			"fixtures",
			"workflows",
			"specification-mvp.yaml",
		),
		join(root, "workflows", "specification-mvp.yaml"),
	);

	// Kernel tests exercise generic workflow behaviour.  The production
	// Specification merge contract lives in Core and is deliberately registered
	// by Core's runtime factory, so this standalone fixture must keep using the
	// generic contract that the plain Kernel registers by default.
	const specificationStagePath = join(
		root,
		"workflows",
		"stages",
		"specification",
		"specification.yaml",
	);
	const specificationStage = await readFile(specificationStagePath, "utf8");
	await writeFile(
		specificationStagePath,
		specificationStage.replace(
			"stage.base-merge/specification-current-snapshot",
			"kernel.base-merge/provisional-artifact-collection",
		),
	);

	return root;
}
