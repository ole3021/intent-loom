import { describe, expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { parseYaml, stringifyYaml } from "../kernel/serialization/yaml.ts";

async function productionTypeScriptFiles(directory: string): Promise<string[]> {
	const entries = await readdir(directory, { withFileTypes: true });
	const nested = await Promise.all(
		entries.map(async (entry) => {
			const path = join(directory, entry.name);
			if (entry.isDirectory()) return productionTypeScriptFiles(path);
			return entry.isFile() && entry.name.endsWith(".ts") ? [path] : [];
		}),
	);
	return nested.flat();
}

describe("Node-compatible YAML runtime", () => {
	test("serializes deterministic, reviewable block-style YAML", () => {
		const shared = { executionId: "exec-1", candidatePath: "candidate.yaml" };
		const value = {
			schemaVersion: "intent-loom.example/v1",
			sourceExecution: shared,
			revision: { sourceExecution: shared },
			empty: [],
			items: [{ id: "INT-001", title: "创建任务" }],
		};

		const content = stringifyYaml(value);

		expect(content.startsWith("schemaVersion:")).toBeTrue();
		expect(content).toContain("\nsourceExecution:\n");
		expect(content).toContain("\nempty: []\n");
		expect(content).toContain("\nitems:\n  - id: INT-001\n");
		expect(content).not.toContain("&");
		expect(content).not.toContain("*");
		expect(content.endsWith("\n")).toBeTrue();
		expect(stringifyYaml(value)).toBe(content);
		expect(parseYaml(content)).toEqual(value);
	});

	test("keeps production TypeScript free of Bun runtime APIs", async () => {
		const files = (
			await Promise.all(
				["kernel", "tools", "interfaces"].map(productionTypeScriptFiles),
			)
		).flat();
		const violations: string[] = [];
		for (const file of files) {
			const content = await readFile(file, "utf8");
			if (
				/\bBun\.|from\s+["']bun(?::[^"']*)?["']|import\s*\(\s*["']bun(?::[^"']*)?["']\s*\)/.test(
					content,
				)
			) {
				violations.push(file);
			}
		}

		expect(violations).toEqual([]);
	});
});
