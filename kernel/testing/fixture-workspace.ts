import { cp, mkdtemp } from "node:fs/promises";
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

	return root;
}
