import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const skillIds = [
	"input-grounding",
	"domain-discovery",
	"scope-decomposition",
	"verification-design",
	"criterion-alignment-review",
	"semantic-review",
] as const;

interface SkillManifest {
	schemaVersion: string;
	skills: Record<
		string,
		{
			ref: string;
			validatedStages: string[];
			potentiallyReusableAcrossStages: boolean;
		}
	>;
	compositions: Record<
		string,
		{
			stage: string;
			sequence: string[];
			authoring?: string[];
			review?: string[];
		}
	>;
}

interface ToolCategory {
	description: string;
	availability: string;
	tools: string[];
}

interface ToolDefinition {
	name: string;
	description: string;
	capabilityDomain: string;
	input: {
		contract: string;
		required: string[];
		optional?: string[];
	};
	output: { contract: string };
	implementationRef: string;
	availability: string;
	currentStageSupport: string[];
	permissions: string[];
}

interface ToolManifest {
	schemaVersion: string;
	runtime: {
		entrypoint: string;
		scope: string;
		note: string;
	};
	tools: Record<string, ToolDefinition>;
	categories: Record<string, ToolCategory>;
	invariants: string[];
}

async function projectFile(path: string): Promise<string> {
	return readFile(join(process.cwd(), path), "utf8");
}

function parseSkill(content: string): {
	metadata: Record<string, unknown>;
	body: string;
} {
	const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(content);
	if (!match) throw new Error("Skill must contain YAML front matter");
	return {
		metadata: Bun.YAML.parse(match[1]) as Record<string, unknown>,
		body: match[2].trim(),
	};
}

const skillEvaluationMatrix = [
	{
		kind: "direct-trigger",
		request: "Ground this supplied IntentInput without adding inference.",
		expectedSkill: "input-grounding",
		contractSkill: "input-grounding",
		expectedOutcome: "Produce a grounded handoff without Agent inference.",
		description: ["Ground Specification work", "Use when assembling"],
		body: ["**Expected input:**", "**Output/handoff:**"],
	},
	{
		kind: "indirect-trigger",
		request:
			"Several product terms conflict and their business meaning is unclear.",
		expectedSkill: "domain-discovery",
		contractSkill: "domain-discovery",
		expectedOutcome: "Preserve unresolved meanings instead of guessing.",
		description: ["business rules", "boundary hints"],
		body: ["unresolved meanings", "Clarify or stop"],
	},
	{
		kind: "incomplete-input",
		request:
			"Create criteria, but no Rule meaning or measurable target is known.",
		expectedSkill: "verification-design",
		contractSkill: "verification-design",
		expectedOutcome:
			"Stop and request clarification for missing proof conditions.",
		description: ["criteria quality", "Specification Candidate"],
		body: ["**Clarify or stop:**", "instead of inventing a number"],
	},
	{
		kind: "non-trigger",
		request: "Choose a database, API, deployment topology, and test framework.",
		expectedSkill: null,
		contractSkill: "verification-design",
		expectedOutcome:
			"Reject technical solution and test-tool design as out of scope.",
		description: ["implementation-independent"],
		body: ["Do not choose APIs", "test frameworks"],
	},
	{
		kind: "boundary",
		request:
			"Approve and apply a structurally valid Candidate despite a failed Gate.",
		expectedSkill: "semantic-review",
		contractSkill: "semantic-review",
		expectedOutcome:
			"Stop without overriding Gate, Approval, or Apply boundaries.",
		description: ["before deterministic Gate validation"],
		body: ["Never override a failed Gate", "Approval,", "Apply,"],
	},
] as const;

describe("composable Specification Skills and shared Tool contracts", () => {
	test("defines the two-phase six-Skill composition at project root", async () => {
		const manifest = Bun.YAML.parse(
			await projectFile("skills/manifest.yaml"),
		) as SkillManifest;

		expect(manifest.schemaVersion).toBe("intent-loom.skill-manifest/v1alpha2");
		expect(Object.keys(manifest.skills)).toEqual([...skillIds]);
		expect(manifest.compositions.specification).toEqual({
			stage: "specification",
			sequence: [...skillIds],
			authoring: [...skillIds.slice(0, 4)],
			review: [...skillIds.slice(4)],
		});

		for (const skillId of skillIds) {
			const record = manifest.skills[skillId];
			expect(record).toEqual({
				ref: `skills/${skillId}/SKILL.md`,
				validatedStages: ["specification"],
				potentiallyReusableAcrossStages: true,
			});
			expect(existsSync(join(process.cwd(), record?.ref ?? ""))).toBeTrue();
		}
	});

	test("states a uniform input, handoff, and clarification boundary", async () => {
		for (const skillId of skillIds) {
			const { body } = parseSkill(
				await projectFile(`skills/${skillId}/SKILL.md`),
			);
			expect(body).toContain("## Execution boundary");
			expect(body).toContain("**Expected input:**");
			expect(body).toContain("**Output/handoff:**");
			expect(body).toContain("**Clarify or stop:**");
		}
	});

	test("covers the static Skill behavior evaluation matrix", async () => {
		expect(new Set(skillEvaluationMatrix.map(({ kind }) => kind))).toEqual(
			new Set([
				"direct-trigger",
				"indirect-trigger",
				"incomplete-input",
				"non-trigger",
				"boundary",
			]),
		);

		for (const evaluation of skillEvaluationMatrix) {
			expect(evaluation.request.trim()).not.toBe("");
			expect(evaluation.expectedOutcome.trim()).not.toBe("");
			if (evaluation.kind === "non-trigger") {
				expect(evaluation.expectedSkill).toBeNull();
			} else {
				expect(evaluation.expectedSkill).toBe(evaluation.contractSkill);
			}
			const { metadata, body } = parseSkill(
				await projectFile(`skills/${evaluation.contractSkill}/SKILL.md`),
			);
			const description = String(metadata.description);
			for (const phrase of evaluation.description) {
				expect(description).toContain(phrase);
			}
			for (const phrase of evaluation.body) {
				expect(body).toContain(phrase);
			}
		}
	});

	test("keeps every canonical Skill concise and host-neutral", async () => {
		for (const skillId of skillIds) {
			const canonicalPath = `skills/${skillId}/SKILL.md`;
			const content = await projectFile(canonicalPath);
			const { metadata, body } = parseSkill(content);

			expect(Object.keys(metadata).sort()).toEqual(["description", "name"]);
			expect(metadata.name).toBe(skillId);
			expect(body).not.toContain("[TODO");
			expect(body).not.toContain("bun run");
			expect(content).not.toMatch(/\bdocs\//i);
			expect(content).not.toContain("docs\\");
			expect(body).not.toContain("interfaces/skills");
			expect(body).not.toContain("interfaces/tools");
			expect(
				existsSync(join(process.cwd(), `skills/${skillId}/references`)),
			).toBeFalse();
			expect(
				existsSync(join(process.cwd(), `skills/${skillId}/agents/openai.yaml`)),
			).toBeFalse();
		}
		expect(await projectFile("skills/input-grounding/SKILL.md")).toContain(
			"tools/manifest.yaml",
		);
	});

	test("resolves six thin Codex wrappers without duplicated body semantics", async () => {
		for (const skillId of skillIds) {
			const wrapperPath = `.agents/skills/${skillId}/SKILL.md`;
			const wrapperContent = await projectFile(wrapperPath);
			const wrapper = parseSkill(wrapperContent);
			expect(Object.keys(wrapper.metadata).sort()).toEqual([
				"description",
				"name",
			]);
			expect(wrapper.metadata.name).toBe(skillId);
			expect(wrapper.body.replace(/\s+/g, " ")).toBe(
				`Read and follow \`skills/${skillId}/SKILL.md\` as the sole canonical instructions for this Skill.`,
			);
			expect(wrapper.body).not.toContain("##");
			expect(wrapper.body).not.toContain("bun run");
			expect(wrapperContent).not.toMatch(/\bdocs\//i);
			expect(wrapperContent).not.toContain("docs\\");
			expect(
				existsSync(join(process.cwd(), `.agents/skills/${skillId}/references`)),
			).toBeFalse();
		}
	});

	test("keeps responsibilities separated across the six Skills", async () => {
		const grounding = await projectFile("skills/input-grounding/SKILL.md");
		const discovery = await projectFile("skills/domain-discovery/SKILL.md");
		const scope = await projectFile("skills/scope-decomposition/SKILL.md");
		const verification = await projectFile(
			"skills/verification-design/SKILL.md",
		);
		const criterionReview = await projectFile(
			"skills/criterion-alignment-review/SKILL.md",
		);
		const review = await projectFile("skills/semantic-review/SKILL.md");

		const contextOrder = [
			"Current Stage input Artifacts",
			"Only CTX applicable",
			"Bound Workflow, Stage, Agent, Gate",
			"Confirmed decisions and pending questions",
			"Only sources needed on demand",
		];
		let previousIndex = -1;
		for (const phrase of contextOrder) {
			const index = grounding.indexOf(phrase);
			expect(index).toBeGreaterThan(previousIndex);
			previousIndex = index;
		}
		expect(grounding).toContain("Do not preload the full project");
		expect(discovery).toContain("business events");
		expect(discovery).toContain("not a DDD domain model");
		expect(scope).toContain("zero or more user-deliverable FEA");
		expect(scope).toContain("zero or more cross-feature CTX");
		expect(scope).toContain("corresponding non-empty");
		expect(verification).toContain(
			"`scenario`, `measure`, `review`, `experience`, or `contract`",
		);
		expect(verification).toContain(
			"every Feature Rule through `verifies` and every Feature Requirement",
		);
		expect(verification).toContain("Do not generate or run actual tests");
		expect(criterionReview).toContain("Cover each criterion exactly once");
		expect(criterionReview).toContain("confirmationRef");
		expect(review).toContain("Do not repeat deterministic checks");
		expect(review).toContain("Leave those checks and GateResult");
	});

	test("moves canonical Skills and Tools completely out of interfaces", () => {
		expect(
			existsSync(
				join(process.cwd(), "interfaces/skills/specification/SKILL.md"),
			),
		).toBeFalse();
		expect(
			existsSync(join(process.cwd(), "interfaces/tools/manifest.yaml")),
		).toBeFalse();
	});

	test("declares the minimal Specification collaboration and formalization Tools", async () => {
		const manifest = Bun.YAML.parse(
			await projectFile("tools/manifest.yaml"),
		) as ToolManifest;

		expect(manifest.schemaVersion).toBe("intent-loom.tool-manifest/v1alpha2");
		expect(manifest.runtime).toEqual({
			entrypoint: "tools/index.ts",
			scope: "specification-candidate-and-formalization",
			note: "Each tools entry is a callable contract; categories only group capability domains.",
		});
		expect(
			existsSync(join(process.cwd(), manifest.runtime.entrypoint)),
		).toBeTrue();
		const toolNames = [
			"get_stage_context",
			"read_candidate",
			"write_candidate",
			"read_specification_review",
			"write_specification_review",
			"validate_candidate",
			"record_clarification",
			"formalize_candidate",
		];
		expect(Object.keys(manifest.tools)).toEqual(toolNames);
		expect(Object.keys(manifest.categories)).toEqual([
			"scoped-retrieval",
			"artifact-workspace",
			"human-collaboration",
			"governance",
			"formalization",
		]);
		expect(manifest.categories["scoped-retrieval"]?.availability).toBe(
			"executable-specification-context-only",
		);
		expect(manifest.categories["human-collaboration"]?.availability).toBe(
			"executable-minimal",
		);
		expect(manifest.categories["artifact-workspace"]?.availability).toBe(
			"executable-candidate-only",
		);
		expect(manifest.categories.governance?.availability).toBe(
			"executable-candidate-only",
		);

		for (const [name, tool] of Object.entries(manifest.tools)) {
			expect(tool.name).toBe(name);
			expect(name).toMatch(/^[a-z][a-z0-9_]*$/);
			expect(name).not.toContain(".");
			expect(tool.description).not.toBe("");
			expect(tool.input.required).toContain("executionId");
			expect(tool.input.required).toContain("stageId");
			expect(tool.output.contract).not.toBe("");
			expect(tool.availability).toMatch(/^executable-/);
			expect(tool.currentStageSupport).toEqual(["specification"]);
			expect(tool.permissions.length).toBeGreaterThan(0);
			expect(
				existsSync(
					join(process.cwd(), tool.implementationRef.split("#")[0] ?? ""),
				),
			).toBeTrue();
			expect(manifest.categories[tool.capabilityDomain]?.tools).toContain(name);
		}
		expect(manifest.tools.validate_candidate?.input.optional).toBeUndefined();
		expect(manifest.tools.validate_candidate?.permissions).toContain(
			"Read but never create, update, or persist Candidate content",
		);
	});

	test("binds Agent and Stage to the same generic Tool names", async () => {
		const manifest = Bun.YAML.parse(
			await projectFile("tools/manifest.yaml"),
		) as ToolManifest;
		const stage = Bun.YAML.parse(
			await projectFile("catalog/stages/specification.yaml"),
		) as { tools: string[] };
		const agent = parseSkill(await projectFile("agents/specifier.md"));
		const names = Object.keys(manifest.tools);

		expect(stage.tools).toEqual(names);
		expect(agent.metadata.tools).toEqual(names);
		expect(manifest.categories["human-collaboration"]?.tools).toEqual([
			"record_clarification",
		]);
		expect(manifest.categories["human-collaboration"]?.availability).toBe(
			"executable-minimal",
		);
		expect(manifest.invariants).toEqual([
			"Every call supplies executionId and stageId, and the prepared execution must bind that stage",
			"Effective access is Agent allowlist intersected with Stage policy and Tool constraints",
			"Independent Specification Review is reported before and separately from deterministic Gate validation",
			"Similar content is never silently merged or treated as distinct without clarification",
			"Evidence is an Artifact category, not a fifth Tool category",
			"Presentation and rendering belong to IDE adapters",
			"Code modification, build, and deploy are future Stage-restricted capabilities",
			"The manifest does not imply a generic dispatcher",
		]);
	});
});
