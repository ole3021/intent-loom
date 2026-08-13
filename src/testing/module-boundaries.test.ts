import { expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

interface BoundaryRule {
	prefix: string;
	allowedAliases: string[];
}

const rules: BoundaryRule[] = [
	{ prefix: "kernel/api/", allowedAliases: [] },
	{ prefix: "kernel/definitions/", allowedAliases: ["#kernel/api"] },
	{ prefix: "kernel/persistence/", allowedAliases: ["#kernel/api"] },
	{ prefix: "kernel/resources/", allowedAliases: ["#kernel/api"] },
	{ prefix: "kernel/runtime/", allowedAliases: ["#kernel/api"] },
	{ prefix: "extensions/", allowedAliases: ["#kernel/api"] },
	{ prefix: "stages/", allowedAliases: ["#kernel/api"] },
	{ prefix: "workflows/", allowedAliases: ["#kernel/api"] },
	{ prefix: "adapters/", allowedAliases: ["#composition"] },
];

async function sourceFiles(root: string): Promise<string[]> {
	const files: string[] = [];
	for (const entry of await readdir(root, { withFileTypes: true })) {
		const target = path.join(root, entry.name);
		if (entry.isDirectory()) files.push(...(await sourceFiles(target)));
		else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts"))
			files.push(target);
	}
	return files;
}

test("production modules obey the Scheme B import boundaries", async () => {
	const sourceRoot = path.resolve(import.meta.dir, "..");
	const violations: string[] = [];
	for (const file of await sourceFiles(sourceRoot)) {
		const relative = path.relative(sourceRoot, file);
		const rule = rules.find((candidate) =>
			relative.startsWith(candidate.prefix),
		);
		if (!rule) continue;
		const content = await readFile(file, "utf8");
		for (const match of content.matchAll(/from\s+["'](#[^"']+)["']/g)) {
			const alias = match[1];
			if (
				alias &&
				!rule.allowedAliases.some(
					(allowed) => alias === allowed || alias.startsWith(`${allowed}/`),
				)
			) {
				violations.push(`${relative} cannot import ${alias}`);
			}
		}
	}
	expect(violations).toEqual([]);
});
