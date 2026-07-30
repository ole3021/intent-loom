import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

interface CommandOperation {
	id: string;
	input: {
		type: string;
		name?: string;
		required: boolean;
	};
	availability: string;
	instructionRef: string;
	handlerRef: string;
	skillComposition?: {
		manifestRef: string;
		id: string;
	};
}

interface CommandManifest {
	namespace: string;
	canonicalGrammar: string;
	defaultOperation: string;
	helpRef: string;
	operations: Record<string, CommandOperation>;
}

async function projectFile(path: string): Promise<string> {
	return readFile(join(process.cwd(), path), "utf8");
}

async function intentManifest(): Promise<CommandManifest> {
	return Bun.YAML.parse(
		await projectFile("interfaces/commands/intent/manifest.yaml"),
	) as CommandManifest;
}

describe("platform-neutral intent commands", () => {
	test("keeps command identity, inputs, availability, and handlers in one Manifest", async () => {
		const manifest = await intentManifest();

		expect(manifest.namespace).toBe("intent");
		expect(manifest.canonicalGrammar).toBe("/intent [operation] [arguments]");
		expect(manifest.defaultOperation).toBe("help");
		expect(manifest.helpRef).toBe("interfaces/commands/intent/help.md");
		expect(manifest.operations).toEqual({
			help: {
				id: "intent.help",
				input: { type: "none", required: false },
				availability: "available",
				instructionRef: "interfaces/commands/intent/operations/help.md",
				handlerRef: "interfaces/commands/intent/operations/help.md",
			},
			test: {
				id: "intent.test",
				input: { type: "text", name: "intent", required: true },
				availability: "available",
				instructionRef: "interfaces/commands/intent/operations/test.md",
				handlerRef: "interfaces/operations/intent-test/handler.ts",
				skillComposition: {
					manifestRef: "skills/manifest.yaml",
					id: "specification",
				},
			},
			feature: {
				id: "intent.feature",
				input: { type: "text", name: "goal", required: true },
				availability: "available",
				instructionRef: "interfaces/commands/intent/operations/feature.md",
				handlerRef: "interfaces/operations/intent-feature/handler.ts",
				skillComposition: {
					manifestRef: "skills/manifest.yaml",
					id: "specification",
				},
			},
		});
	});

	test("keeps shared operation semantics outside host adapters", async () => {
		const help = await projectFile("interfaces/commands/intent/help.md");
		const testOperation = await projectFile(
			"interfaces/commands/intent/operations/test.md",
		);
		const featureOperation = await projectFile(
			"interfaces/commands/intent/operations/feature.md",
		);
		const hostFiles = await Promise.all([
			projectFile("interfaces/agent-ides/cursor/intent.md"),
			projectFile("interfaces/agent-ides/codex/skill.md"),
			projectFile("interfaces/agent-ides/opencode/intent.md"),
			projectFile(".cursor/commands/intent.md"),
			projectFile(".cursor/commands/intent-test.md"),
			projectFile(".agents/skills/intent/SKILL.md"),
			projectFile(".opencode/commands/intent.md"),
		]);

		expect(help).toContain("manifest.yaml");
		expect(help).not.toContain("/intent [operation] [arguments]");
		expect(testOperation).toContain(
			"existing candidate-only specification test",
		);
		expect(testOperation).toContain("entry's `skillComposition`");
		expect(testOperation).toContain("bun run intent:test prepare");
		expect(testOperation).toContain("Feature and");
		expect(testOperation).toContain("Context lists");
		expect(testOperation).toContain("empty-list absence-reason rules");
		expect(testOperation).toContain("internal `stage-context` operation");
		expect(testOperation).toContain("internal\n   `write-candidate` operation");
		expect(testOperation).toContain(
			"Never write the\n   returned `candidatePath` directly",
		);
		expect(testOperation).toContain("Independent review is checked before the");
		expect(featureOperation).toContain("formal Specification artifacts");
		expect(featureOperation).toContain("near-duplicate Rules");
		for (const hostFile of hostFiles) {
			expect(hostFile).not.toContain("bun run");
			expect(hostFile).not.toContain("intent.help");
			expect(hostFile).not.toContain("intent.test");
			expect(hostFile).not.toContain("intent.feature");
		}
	});

	test("maps Cursor discovery and deprecated alias through the thin router", async () => {
		const registration = await projectFile(".cursor/commands/intent.md");
		const alias = await projectFile(".cursor/commands/intent-test.md");
		const router = await projectFile("interfaces/agent-ides/cursor/intent.md");

		expect(registration).toContain("interfaces/agent-ides/cursor/intent.md");
		expect(alias).toContain("deprecated host alias");
		expect(alias).toContain("interfaces/agent-ides/cursor/intent.md");
		expect(alias).toContain("`test` followed by");
		expect(router).toContain("interfaces/commands/intent/manifest.yaml");
		expect(router).toContain("defaultOperation");
		expect(router).toContain("instructionRef");
		expect(router).toContain("handlerRef");
		expect(router).toContain("skillComposition");
		expect(router).toContain("Never pass raw host");
	});

	test("discovers Codex through a native repository Skill using the same Manifest", async () => {
		const discovery = await projectFile(".agents/skills/intent/SKILL.md");
		const adapter = await projectFile("interfaces/agent-ides/codex/skill.md");

		expect(discovery).toMatch(/^---\nname: intent\ndescription: .+\n---\n/);
		expect(discovery).toContain("interfaces/agent-ides/codex/skill.md");
		expect(adapter).toContain("$intent");
		expect(adapter).toContain("$intent test <intent>");
		expect(adapter).toContain("$intent feature <goal>");
		expect(adapter).toContain("interfaces/commands/intent/manifest.yaml");
		expect(adapter).toContain("instructionRef");
		expect(adapter).toContain("handlerRef");
		expect(adapter).toContain("skillComposition");
		expect(adapter).toContain("Do not duplicate operation semantics");
		expect(adapter).not.toContain(".cursor/commands");
		expect(adapter).not.toContain("Cursor");
	});

	test("maps OpenCode's native project command through the shared Manifest", async () => {
		const discovery = await projectFile(".opencode/commands/intent.md");
		const adapter = await projectFile(
			"interfaces/agent-ides/opencode/intent.md",
		);

		expect(discovery).toMatch(
			/^---\ndescription: Route Intent Loom operations through the shared command Manifest\n---\n/,
		);
		expect(discovery).toContain("@interfaces/agent-ides/opencode/intent.md");
		expect(discovery).toContain("$ARGUMENTS");
		expect(adapter).toContain("interfaces/commands/intent/manifest.yaml");
		expect(adapter).toContain("defaultOperation");
		expect(adapter).toContain("operation key");
		expect(adapter).toContain("instructionRef");
		expect(adapter).toContain("handlerRef");
		expect(adapter).toContain("skillComposition");
		expect(adapter).toContain("Do not copy operation");
		expect(adapter).not.toContain(".cursor/commands");
		expect(adapter).not.toContain(".agents/skills");
	});

	test("keeps the internal bridge on the shared operation handler", async () => {
		const packageManifest = JSON.parse(await projectFile("package.json"));
		const handler = await projectFile(
			"interfaces/operations/intent-test/handler.ts",
		);

		expect(packageManifest.scripts["intent:test"]).toBe(
			"bun run interfaces/operations/intent-test/handler.ts",
		);
		expect(handler).toContain('command === "prepare"');
		expect(handler).toContain('command === "stage-context"');
		expect(handler).toContain('command === "write-candidate"');
		expect(handler).toContain('command === "complete"');
		expect(handler).toContain("../../../kernel/index.ts");
		expect(handler).toContain("../../../tools/index.ts");
		expect(handler).toContain("validateCandidate");
		const writeBranch = handler.slice(
			handler.indexOf('if (command === "write-candidate")'),
			handler.indexOf('if (command === "complete")'),
		);
		const completeBranch = handler.slice(
			handler.indexOf('if (command === "complete")'),
			handler.indexOf('throw new IntentTestError(\n\t\t"INVALID_COMMAND"'),
		);
		expect(writeBranch).toContain(
			"candidateContent: await readStandardInput()",
		);
		expect(completeBranch).toContain("await validateCandidate");
		expect(completeBranch).not.toContain("candidateContent");
		expect(handler).not.toContain("cursor");
	});
});
