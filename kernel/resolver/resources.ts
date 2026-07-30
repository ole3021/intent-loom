import { IntentTestError } from "../contracts/errors.ts";
import type {
	AgentDefinition,
	ArtifactDefinition,
	GateDefinition,
	LoadedResource,
	RecordValue,
	StageContractDefinition,
} from "../contracts/types.ts";
import { readWorkspaceText, sha256 } from "../execution/execution-store.ts";
import { parseYaml } from "../serialization/yaml.ts";
import {
	parseAgentMarkdownDefinition,
	parseArtifactDefinition,
	parseGateDefinition,
	parseStageContractDefinition,
} from "./definitions.ts";

type ResourceKind = "agent" | "artifact" | "gate" | "stage";

const resourceRefPattern = /^(agent|artifact|gate|stage)\/([a-z][a-z0-9-]*)$/;
const skillIdPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const callableToolNamePattern = /^[a-z][a-z0-9_]*$/;

export interface CallableToolDefinition {
	name: string;
	description: string;
	capabilityDomain: string;
	inputContract: string;
	outputContract: string;
	implementationRef: string;
	availability: string;
	currentStageSupport: string[];
	permissions: string[];
}

interface SkillCapabilityDefinition {
	ref: string;
	validatedStages: string[];
	potentiallyReusableAcrossStages: boolean;
}

interface SkillCompositionDefinition {
	stage: string;
	sequence: string[];
	authoring?: string[];
	review?: string[];
}

interface AgentCapabilityManifest {
	kind: "skills" | "tools";
	ids: string[];
	skills?: Record<string, SkillCapabilityDefinition>;
	compositions?: Record<string, SkillCompositionDefinition>;
	tools?: Record<string, CallableToolDefinition>;
}

export interface LoadedAgentResource extends LoadedResource<AgentDefinition> {
	capabilityManifests: Array<LoadedResource<AgentCapabilityManifest>>;
}

function parseResourceYaml(content: string, label: string): unknown {
	try {
		return parseYaml(content);
	} catch (error) {
		throw new IntentTestError(
			"INVALID_YAML",
			`${label}: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
}

function requiredManifestObject(value: unknown, label: string): RecordValue {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must be an object`,
		);
	}
	return value as RecordValue;
}

function requiredManifestText(value: unknown, label: string): string {
	if (typeof value !== "string" || value.trim() === "") {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must be a non-empty string`,
		);
	}
	return value;
}

function requiredManifestTextArray(
	value: unknown,
	label: string,
	allowEmpty = false,
): string[] {
	if (
		!Array.isArray(value) ||
		(!allowEmpty && value.length === 0) ||
		value.some((item) => typeof item !== "string" || item.trim() === "")
	) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must be ${allowEmpty ? "a" : "a non-empty"} string array`,
		);
	}
	return value as string[];
}

function requiredManifestBoolean(value: unknown, label: string): boolean {
	if (typeof value !== "boolean") {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must be a boolean`,
		);
	}
	return value;
}

function parseSkillCapabilities(value: unknown): {
	skills: Record<string, SkillCapabilityDefinition>;
	compositions: Record<string, SkillCompositionDefinition>;
} {
	const root = requiredManifestObject(value, "skills manifest");
	if (
		requiredManifestText(
			root.schemaVersion,
			"skills manifest.schemaVersion",
		) !== "intent-loom.skill-manifest/v1alpha2"
	) {
		throw new IntentTestError(
			"UNSUPPORTED_SCHEMA",
			`Unsupported skills manifest schema: ${String(root.schemaVersion)}`,
		);
	}
	const rawSkills = requiredManifestObject(
		root.skills,
		"skills manifest.skills",
	);
	const ids = Object.keys(rawSkills);
	if (ids.length === 0) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			"skills manifest.skills must not be empty",
		);
	}
	const skills: Record<string, SkillCapabilityDefinition> = {};
	for (const id of ids) {
		if (!skillIdPattern.test(id)) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`skills manifest contains invalid Skill ID ${id}`,
			);
		}
		const entry = requiredManifestObject(
			rawSkills[id],
			`skills manifest.skills.${id}`,
		);
		const ref = requiredManifestText(
			entry.ref,
			`skills manifest.skills.${id}.ref`,
		);
		if (ref !== `skills/${id}/SKILL.md`) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Skill ${id} must use canonical ref skills/${id}/SKILL.md`,
			);
		}
		const validatedStages = requiredManifestTextArray(
			entry.validatedStages,
			`skills manifest.skills.${id}.validatedStages`,
		);
		if (
			new Set(validatedStages).size !== validatedStages.length ||
			validatedStages.some((stageId) => !skillIdPattern.test(stageId))
		) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Skill ${id} validatedStages must contain unique stable Stage IDs`,
			);
		}
		skills[id] = {
			ref,
			validatedStages,
			potentiallyReusableAcrossStages: requiredManifestBoolean(
				entry.potentiallyReusableAcrossStages,
				`skills manifest.skills.${id}.potentiallyReusableAcrossStages`,
			),
		};
	}

	const rawCompositions = requiredManifestObject(
		root.compositions,
		"skills manifest.compositions",
	);
	const compositions: Record<string, SkillCompositionDefinition> = {};
	for (const [id, rawComposition] of Object.entries(rawCompositions)) {
		const composition = requiredManifestObject(
			rawComposition,
			`skills manifest.compositions.${id}`,
		);
		const stage = requiredManifestText(
			composition.stage,
			`skills manifest.compositions.${id}.stage`,
		);
		const sequence = requiredManifestTextArray(
			composition.sequence,
			`skills manifest.compositions.${id}.sequence`,
		);
		if (new Set(sequence).size !== sequence.length) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Skill composition ${id} must not contain duplicate Skill IDs`,
			);
		}
		const authoring =
			composition.authoring === undefined
				? undefined
				: requiredManifestTextArray(
						composition.authoring,
						`skills manifest.compositions.${id}.authoring`,
					);
		const review =
			composition.review === undefined
				? undefined
				: requiredManifestTextArray(
						composition.review,
						`skills manifest.compositions.${id}.review`,
					);
		if (
			(authoring === undefined) !== (review === undefined) ||
			(authoring &&
				review &&
				[...authoring, ...review].join("|") !== sequence.join("|"))
		) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Skill composition ${id} authoring and review phases must partition sequence in order`,
			);
		}
		for (const skillId of sequence) {
			const skill = skills[skillId];
			if (!skill) {
				throw new IntentTestError(
					"INVALID_DEFINITION",
					`Skill composition ${id} references unknown Skill ${skillId}`,
				);
			}
			if (!skill.validatedStages.includes(stage)) {
				throw new IntentTestError(
					"INVALID_DEFINITION",
					`Skill ${skillId} is not validated for Stage ${stage}`,
				);
			}
		}
		compositions[id] = {
			stage,
			sequence,
			...(authoring ? { authoring } : {}),
			...(review ? { review } : {}),
		};
	}
	if (Object.keys(compositions).length === 0) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			"skills manifest.compositions must not be empty",
		);
	}
	return { skills, compositions };
}

function parseCallableTools(
	value: unknown,
): Record<string, CallableToolDefinition> {
	const root = requiredManifestObject(value, "tools manifest");
	if (
		requiredManifestText(root.schemaVersion, "tools manifest.schemaVersion") !==
		"intent-loom.tool-manifest/v1alpha2"
	) {
		throw new IntentTestError(
			"UNSUPPORTED_SCHEMA",
			`Unsupported tools manifest schema: ${String(root.schemaVersion)}`,
		);
	}
	const categories = requiredManifestObject(
		root.categories,
		"tools manifest.categories",
	);
	const categoryTools = new Map<string, string[]>();
	for (const [categoryId, rawCategory] of Object.entries(categories)) {
		const category = requiredManifestObject(
			rawCategory,
			`tools manifest.categories.${categoryId}`,
		);
		categoryTools.set(
			categoryId,
			requiredManifestTextArray(
				category.tools,
				`tools manifest.categories.${categoryId}.tools`,
				true,
			),
		);
	}
	const rawTools = requiredManifestObject(root.tools, "tools manifest.tools");
	const tools: Record<string, CallableToolDefinition> = {};
	for (const [name, rawTool] of Object.entries(rawTools)) {
		if (!callableToolNamePattern.test(name)) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`tools manifest contains invalid callable Tool name ${name}`,
			);
		}
		const tool = requiredManifestObject(
			rawTool,
			`tools manifest.tools.${name}`,
		);
		const declaredName = requiredManifestText(
			tool.name,
			`tools manifest.tools.${name}.name`,
		);
		if (declaredName !== name) {
			throw new IntentTestError(
				"RESOURCE_IDENTITY_MISMATCH",
				`Tool ${name} does not match its declared name ${declaredName}`,
			);
		}
		const capabilityDomain = requiredManifestText(
			tool.capabilityDomain,
			`tools manifest.tools.${name}.capabilityDomain`,
		);
		const toolsInCategory = categoryTools.get(capabilityDomain);
		if (!toolsInCategory?.includes(name)) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Tool ${name} is not listed by capability domain ${capabilityDomain}`,
			);
		}
		const input = requiredManifestObject(
			tool.input,
			`tools manifest.tools.${name}.input`,
		);
		const requiredInputs = requiredManifestTextArray(
			input.required,
			`tools manifest.tools.${name}.input.required`,
		);
		if (
			!requiredInputs.includes("executionId") ||
			!requiredInputs.includes("stageId")
		) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Tool ${name} must require executionId and stageId`,
			);
		}
		if (input.optional !== undefined) {
			requiredManifestTextArray(
				input.optional,
				`tools manifest.tools.${name}.input.optional`,
				true,
			);
		}
		const output = requiredManifestObject(
			tool.output,
			`tools manifest.tools.${name}.output`,
		);
		tools[name] = {
			name,
			description: requiredManifestText(
				tool.description,
				`tools manifest.tools.${name}.description`,
			),
			capabilityDomain,
			inputContract: requiredManifestText(
				input.contract,
				`tools manifest.tools.${name}.input.contract`,
			),
			outputContract: requiredManifestText(
				output.contract,
				`tools manifest.tools.${name}.output.contract`,
			),
			implementationRef: requiredManifestText(
				tool.implementationRef,
				`tools manifest.tools.${name}.implementationRef`,
			),
			availability: requiredManifestText(
				tool.availability,
				`tools manifest.tools.${name}.availability`,
			),
			currentStageSupport: requiredManifestTextArray(
				tool.currentStageSupport,
				`tools manifest.tools.${name}.currentStageSupport`,
			),
			permissions: requiredManifestTextArray(
				tool.permissions,
				`tools manifest.tools.${name}.permissions`,
			),
		};
	}
	if (Object.keys(tools).length === 0) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			"tools manifest must declare at least one callable Tool",
		);
	}
	for (const [categoryId, names] of categoryTools) {
		for (const name of names) {
			if (!tools[name] || tools[name].capabilityDomain !== categoryId) {
				throw new IntentTestError(
					"INVALID_DEFINITION",
					`Capability domain ${categoryId} references unknown Tool ${name}`,
				);
			}
		}
	}
	return tools;
}

async function loadAgentCapabilityManifest(
	workspaceRoot: string,
	kind: AgentCapabilityManifest["kind"],
	path: string,
): Promise<LoadedResource<AgentCapabilityManifest>> {
	let content: string;
	try {
		content = await readWorkspaceText(workspaceRoot, path);
	} catch (error) {
		if (
			typeof error === "object" &&
			error !== null &&
			"code" in error &&
			error.code === "ENOENT"
		) {
			throw new IntentTestError(
				"RESOURCE_NOT_FOUND",
				`Agent capability manifest not found: ${path}`,
			);
		}
		throw error;
	}
	const parsed = parseResourceYaml(content, path);
	const skills = kind === "skills" ? parseSkillCapabilities(parsed) : undefined;
	const tools = kind === "tools" ? parseCallableTools(parsed) : undefined;
	return {
		definition: {
			kind,
			ids:
				kind === "skills"
					? Object.keys(skills?.skills ?? {})
					: Object.keys(tools ?? {}),
			...(skills ?? {}),
			...(tools ? { tools } : {}),
		},
		ref: `manifest/${kind}`,
		path,
		digest: sha256(content),
	};
}

async function loadResource<T>(
	workspaceRoot: string,
	ref: string,
	expectedKind: ResourceKind,
): Promise<LoadedResource<T>> {
	const match = resourceRefPattern.exec(ref);
	if (!match) {
		throw new IntentTestError(
			"INVALID_RESOURCE_REF",
			`Invalid resource reference: ${ref}`,
		);
	}
	const [, kind, id] = match;
	if (kind !== expectedKind) {
		throw new IntentTestError(
			"RESOURCE_TYPE_MISMATCH",
			`Expected ${expectedKind} reference, received ${ref}`,
		);
	}
	const path =
		kind === "agent" ? `agents/${id}.md` : `catalog/${kind}s/${id}.yaml`;
	let content: string;
	try {
		content = await readWorkspaceText(workspaceRoot, path);
	} catch (error) {
		if (
			typeof error === "object" &&
			error !== null &&
			"code" in error &&
			error.code === "ENOENT"
		) {
			throw new IntentTestError(
				"RESOURCE_NOT_FOUND",
				`Resource not found: ${ref}`,
			);
		}
		throw error;
	}
	const definition =
		kind === "agent"
			? parseAgentMarkdownDefinition(content, path)
			: kind === "artifact"
				? parseArtifactDefinition(parseResourceYaml(content, path))
				: kind === "stage"
					? parseStageContractDefinition(parseResourceYaml(content, path))
					: parseGateDefinition(parseResourceYaml(content, path));
	const definitionIdentity =
		kind === "agent"
			? (definition as AgentDefinition).name
			: (definition as { id: string }).id;
	if (definitionIdentity !== id) {
		throw new IntentTestError(
			"RESOURCE_IDENTITY_MISMATCH",
			`${ref} does not match the resource content`,
		);
	}
	return {
		definition: definition as T,
		ref,
		path,
		digest: sha256(content),
	};
}

export async function loadAgentResource(
	workspaceRoot: string,
	ref: string,
): Promise<LoadedAgentResource> {
	const agent = await loadResource<AgentDefinition>(
		workspaceRoot,
		ref,
		"agent",
	);
	const capabilityManifests = await Promise.all([
		loadAgentCapabilityManifest(
			workspaceRoot,
			"skills",
			"skills/manifest.yaml",
		),
		loadAgentCapabilityManifest(workspaceRoot, "tools", "tools/manifest.yaml"),
	]);
	const availableSkills = new Set(
		capabilityManifests.find(({ definition }) => definition.kind === "skills")
			?.definition.ids ?? [],
	);
	const availableTools = new Set(
		capabilityManifests.find(({ definition }) => definition.kind === "tools")
			?.definition.ids ?? [],
	);
	for (const skillId of agent.definition.skills) {
		if (!availableSkills.has(skillId)) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Agent ${agent.definition.name} references unknown Skill ${skillId}`,
			);
		}
	}
	for (const toolId of agent.definition.tools) {
		if (!availableTools.has(toolId)) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Agent ${agent.definition.name} references unknown callable Tool ${toolId}`,
			);
		}
	}
	return { ...agent, capabilityManifests };
}

function callableTools(
	agent: LoadedAgentResource,
): Record<string, CallableToolDefinition> {
	return (
		agent.capabilityManifests.find(
			({ definition }) => definition.kind === "tools",
		)?.definition.tools ?? {}
	);
}

export function validateStageSkillPolicy(
	stage: LoadedResource<StageContractDefinition>,
	agent: LoadedAgentResource,
): void {
	const manifest = agent.capabilityManifests.find(
		({ definition }) => definition.kind === "skills",
	)?.definition;
	const composition = manifest?.compositions?.[stage.definition.id];
	if (!composition || composition.stage !== stage.definition.id) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`Stage ${stage.definition.id} must have a matching Skill composition`,
		);
	}
	if (
		composition.sequence.length !== agent.definition.skills.length ||
		composition.sequence.some(
			(skillId, index) => agent.definition.skills[index] !== skillId,
		)
	) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`Agent ${agent.definition.name} Skills must match the ${stage.definition.id} composition`,
		);
	}
	for (const skillId of agent.definition.skills) {
		if (
			!manifest.skills?.[skillId]?.validatedStages.includes(stage.definition.id)
		) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Skill ${skillId} is not validated for Stage ${stage.definition.id}`,
			);
		}
	}
}

export function validateStageToolPolicy(
	stage: LoadedResource<StageContractDefinition>,
	agent: LoadedAgentResource,
): void {
	const tools = callableTools(agent);
	for (const name of stage.definition.tools) {
		const tool = tools[name];
		if (!tool) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Stage ${stage.definition.id} references unknown callable Tool ${name}`,
			);
		}
		if (
			!tool.availability.startsWith("executable") ||
			!tool.currentStageSupport.includes(stage.definition.id)
		) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Tool ${name} is not executable for Stage ${stage.definition.id}`,
			);
		}
	}
}

export function assertAgentStageToolAccess(
	stage: LoadedResource<StageContractDefinition>,
	agent: LoadedAgentResource,
	name: string,
): CallableToolDefinition {
	validateStageToolPolicy(stage, agent);
	const tool = callableTools(agent)[name];
	if (!tool?.currentStageSupport.includes(stage.definition.id)) {
		throw new IntentTestError(
			"UNSUPPORTED_TOOL_STAGE",
			`Tool ${name} does not support Stage ${stage.definition.id}`,
		);
	}
	if (!stage.definition.tools.includes(name)) {
		throw new IntentTestError(
			"TOOL_NOT_ALLOWED",
			`Stage ${stage.definition.id} does not allow Tool ${name}`,
		);
	}
	if (!agent.definition.tools.includes(name)) {
		throw new IntentTestError(
			"TOOL_NOT_ALLOWED",
			`Agent ${agent.definition.name} does not allow Tool ${name}`,
		);
	}
	return tool;
}

export function loadGateResource(
	workspaceRoot: string,
	ref: string,
): Promise<LoadedResource<GateDefinition>> {
	return loadResource(workspaceRoot, ref, "gate");
}

export function loadArtifactResource(
	workspaceRoot: string,
	ref: string,
): Promise<LoadedResource<ArtifactDefinition>> {
	return loadResource(workspaceRoot, ref, "artifact");
}

export interface LoadedGateContract {
	gate: LoadedResource<GateDefinition>;
	candidateArtifact: LoadedResource<ArtifactDefinition>;
	memberArtifacts: Record<string, LoadedResource<ArtifactDefinition>>;
}

export async function loadGateContract(
	workspaceRoot: string,
	ref: string,
): Promise<LoadedGateContract> {
	const gate = await loadGateResource(workspaceRoot, ref);
	const candidateArtifact = await loadArtifactResource(
		workspaceRoot,
		gate.definition.candidate.artifactRef,
	);
	if (
		candidateArtifact.definition.kind !== gate.definition.candidate.kind ||
		Object.keys(candidateArtifact.definition.members).length === 0
	) {
		throw new IntentTestError(
			"GATE_ARTIFACT_MISMATCH",
			`Gate ${ref} must reference a non-empty Bundle Artifact of kind ${gate.definition.candidate.kind}`,
		);
	}
	const memberArtifacts: Record<
		string,
		LoadedResource<ArtifactDefinition>
	> = {};
	for (const [memberKey, member] of Object.entries(
		candidateArtifact.definition.members,
	)) {
		memberArtifacts[memberKey] = await loadArtifactResource(
			workspaceRoot,
			member.artifactRef,
		);
	}
	return { gate, candidateArtifact, memberArtifacts };
}

export function loadStageContractResource(
	workspaceRoot: string,
	ref: string,
): Promise<LoadedResource<StageContractDefinition>> {
	return loadResource(workspaceRoot, ref, "stage");
}

export interface LoadedStageContractGraph {
	stage: LoadedResource<StageContractDefinition>;
	artifacts: Array<LoadedResource<ArtifactDefinition>>;
}

export async function loadStageContractGraph(
	workspaceRoot: string,
	stageRef: string,
): Promise<LoadedStageContractGraph> {
	const stage = await loadStageContractResource(workspaceRoot, stageRef);
	const refs = [
		...stage.definition.input.map(({ artifactRef }) => artifactRef),
		...stage.definition.candidateOutput.map(({ artifactRef }) => artifactRef),
		...stage.definition.formalOutput.map(({ artifactRef }) => artifactRef),
	];
	const resolved = new Map<string, LoadedResource<ArtifactDefinition>>();

	for (let index = 0; index < refs.length; index += 1) {
		const ref = refs[index];
		if (resolved.has(ref)) {
			continue;
		}
		const artifact = await loadArtifactResource(workspaceRoot, ref);
		resolved.set(ref, artifact);
		refs.push(
			...Object.values(artifact.definition.members).map(
				({ artifactRef }) => artifactRef,
			),
		);
	}

	return { stage, artifacts: [...resolved.values()] };
}
