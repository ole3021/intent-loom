import { IntentTestError } from "../contracts/errors.ts";
import type {
	AgentDefinition,
	ArtifactCardinality,
	ArtifactDefinition,
	ArtifactMemberDefinition,
	ArtifactSlotDefinition,
	GateDefinition,
	LoadedWorkflow,
	RecordValue,
	StageBinding,
	StageContractDefinition,
	WorkflowDefinition,
} from "../contracts/types.ts";
import { schemas } from "../contracts/types.ts";
import { readWorkspaceText, sha256 } from "../execution/execution-store.ts";
import { parseYaml } from "../serialization/yaml.ts";

const workflowPath = "catalog/workflows/feature-delivery.yaml";
const artifactMemberKeyPattern = /^[a-z][a-zA-Z0-9]*$/;
const artifactIdPrefixPattern = /^[A-Z][A-Z0-9]*-$/;
const artifactRefPattern = /^artifact\/[a-z][a-z0-9-]*$/;
const agentCapabilityIdPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const callableToolNamePattern = /^[a-z][a-z0-9_]*$/;

function requiredObject(value: unknown, label: string): RecordValue {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must be an object`,
		);
	}
	return value as RecordValue;
}

function requiredText(value: unknown, label: string): string {
	if (typeof value !== "string" || value.trim() === "") {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must be a non-empty string`,
		);
	}
	return value;
}

function rejectUnknownKeys(
	value: RecordValue,
	allowed: string[],
	label: string,
): void {
	const unknown = Object.keys(value).find((key) => !allowed.includes(key));
	if (unknown) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} contains unsupported field ${unknown}`,
		);
	}
}

function requiredIdentifierList(
	value: unknown,
	label: string,
	pattern: RegExp,
): string[] {
	if (!Array.isArray(value) || value.length === 0) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must be a non-empty string array`,
		);
	}
	const identifiers = value.map((item, index) => {
		const identifier = requiredText(item, `${label}[${index}]`);
		if (!pattern.test(identifier)) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`${label}[${index}] is not a valid stable ID`,
			);
		}
		return identifier;
	});
	if (new Set(identifiers).size !== identifiers.length) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must not contain duplicate IDs`,
		);
	}
	return identifiers;
}

function parseCardinality(value: unknown, label: string): ArtifactCardinality {
	if (value !== "one" && value !== "zero-or-more") {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must be one or zero-or-more`,
		);
	}
	return value;
}

function optionalArtifactMembers(
	value: unknown,
	label: string,
): Record<string, ArtifactMemberDefinition> {
	if (value === undefined) {
		return {};
	}
	const rawMembers = requiredObject(value, label);
	const entries = Object.entries(rawMembers);
	if (entries.length === 0) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must not be empty when declared`,
		);
	}
	const members: Record<string, ArtifactMemberDefinition> = {};
	const absenceReasonFields = new Set<string>();
	for (const [memberKey, rawMember] of entries) {
		if (!artifactMemberKeyPattern.test(memberKey)) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`${label} key ${memberKey} must be a lower-camel identifier`,
			);
		}
		const member = requiredObject(rawMember, `${label}.${memberKey}`);
		const ref = requiredText(
			member.artifactRef,
			`${label}.${memberKey}.artifactRef`,
		);
		if (!artifactRefPattern.test(ref)) {
			throw new IntentTestError(
				"INVALID_RESOURCE_REF",
				`${label}.${memberKey}.artifactRef must be an artifact resource reference`,
			);
		}
		const cardinality = parseCardinality(
			member.cardinality,
			`${label}.${memberKey}.cardinality`,
		);
		const absenceReasonField =
			member.absenceReasonField === undefined
				? undefined
				: requiredText(
						member.absenceReasonField,
						`${label}.${memberKey}.absenceReasonField`,
					);
		if (
			cardinality === "zero-or-more" &&
			(!absenceReasonField ||
				!artifactMemberKeyPattern.test(absenceReasonField))
		) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`${label}.${memberKey} requires a lower-camel absenceReasonField`,
			);
		}
		if (cardinality === "one" && absenceReasonField) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`${label}.${memberKey} cannot declare an absenceReasonField`,
			);
		}
		if (
			absenceReasonField &&
			(absenceReasonField === memberKey ||
				absenceReasonFields.has(absenceReasonField))
		) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`${label}.${memberKey}.absenceReasonField must be unique`,
			);
		}
		if (absenceReasonField) {
			absenceReasonFields.add(absenceReasonField);
		}
		members[memberKey] = {
			artifactRef: ref,
			cardinality,
			...(absenceReasonField ? { absenceReasonField } : {}),
		};
	}
	return members;
}

function requiredArtifactSlots(
	value: unknown,
	label: string,
): ArtifactSlotDefinition[] {
	if (!Array.isArray(value) || value.length === 0) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must be a non-empty artifact slot array`,
		);
	}
	const slots = value.map((rawSlot, index) => {
		const slot = requiredObject(rawSlot, `${label}[${index}]`);
		const artifactRef = requiredText(
			slot.artifactRef,
			`${label}[${index}].artifactRef`,
		);
		if (!artifactRefPattern.test(artifactRef)) {
			throw new IntentTestError(
				"INVALID_RESOURCE_REF",
				`${label}[${index}].artifactRef must be an artifact resource reference`,
			);
		}
		return {
			artifactRef,
			cardinality: parseCardinality(
				slot.cardinality,
				`${label}[${index}].cardinality`,
			),
		};
	});
	if (
		new Set(slots.map(({ artifactRef }) => artifactRef)).size !== slots.length
	) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must not contain duplicate artifact refs`,
		);
	}
	return slots;
}

function parseDefinitionYaml(content: string, label: string): unknown {
	try {
		return parseYaml(content);
	} catch (error) {
		throw new IntentTestError(
			"INVALID_YAML",
			`${label}: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
}

function parseMarkdownFrontMatter(
	content: string,
	label: string,
): { metadata: RecordValue; body: string } {
	const source = content.startsWith("\uFEFF") ? content.slice(1) : content;
	const match =
		/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(source);
	if (!match) {
		throw new IntentTestError(
			"INVALID_FRONT_MATTER",
			`${label} must start with YAML front matter enclosed by ---`,
		);
	}
	const [, metadataSource, body] = match;
	const metadata = requiredObject(
		parseDefinitionYaml(metadataSource, `${label} front matter`),
		`${label} front matter`,
	);
	if ("instructions" in metadata) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} front matter must not declare instructions`,
		);
	}
	return { metadata, body };
}

export function parseWorkflowDefinition(value: unknown): WorkflowDefinition {
	const root = requiredObject(value, "workflow");
	const schemaVersion = requiredText(
		root.schemaVersion,
		"workflow.schemaVersion",
	);
	if (schemaVersion !== schemas.workflow) {
		throw new IntentTestError(
			"UNSUPPORTED_SCHEMA",
			`Unsupported workflow schema: ${schemaVersion}`,
		);
	}

	const stages: Record<string, StageBinding> = {};
	for (const [stageId, rawBinding] of Object.entries(
		requiredObject(root.stages, "workflow.stages"),
	)) {
		const binding = requiredObject(rawBinding, `workflow.stages.${stageId}`);
		const stageRef =
			binding.stageRef === undefined
				? undefined
				: requiredText(binding.stageRef, `${stageId}.stageRef`);
		stages[stageId] = {
			...(stageRef ? { stageRef } : {}),
			agentRef: requiredText(binding.agentRef, `${stageId}.agentRef`),
			gateRef: requiredText(binding.gateRef, `${stageId}.gateRef`),
		};
	}
	if (Object.keys(stages).length === 0) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			"workflow.stages must not be empty",
		);
	}

	const routes: Record<string, { sequence: string[] }> = {};
	for (const [routeId, rawRoute] of Object.entries(
		requiredObject(root.routes, "workflow.routes"),
	)) {
		const rawSequence = requiredObject(
			rawRoute,
			`workflow.routes.${routeId}`,
		).sequence;
		if (!Array.isArray(rawSequence) || rawSequence.length === 0) {
			throw new IntentTestError(
				"INVALID_DEFINITION",
				`Route ${routeId} must contain a non-empty sequence`,
			);
		}
		const sequence = rawSequence.map((stageId, index) =>
			requiredText(stageId, `route ${routeId} stage ${index}`),
		);
		for (const stageId of sequence) {
			if (!stages[stageId]) {
				throw new IntentTestError(
					"DANGLING_STAGE",
					`Route ${routeId} references unknown stage ${stageId}`,
				);
			}
		}
		routes[routeId] = { sequence };
	}
	if (Object.keys(routes).length === 0) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			"workflow.routes must not be empty",
		);
	}

	return {
		schemaVersion,
		id: requiredText(root.id, "workflow.id"),
		stages,
		routes,
	};
}

export function parseAgentDefinition(value: unknown): AgentDefinition {
	const root = requiredObject(value, "agent");
	rejectUnknownKeys(
		root,
		["name", "description", "skills", "tools", "instructions"],
		"agent",
	);
	return {
		name: requiredText(root.name, "agent.name"),
		description: requiredText(root.description, "agent.description"),
		skills: requiredIdentifierList(
			root.skills,
			"agent.skills",
			agentCapabilityIdPattern,
		),
		tools: requiredIdentifierList(
			root.tools,
			"agent.tools",
			callableToolNamePattern,
		),
		instructions: requiredText(root.instructions, "agent.instructions"),
	};
}

export function parseAgentMarkdownDefinition(
	content: string,
	label: string,
): AgentDefinition {
	const { metadata, body } = parseMarkdownFrontMatter(content, label);
	rejectUnknownKeys(
		metadata,
		["name", "description", "skills", "tools"],
		`${label} front matter`,
	);
	return parseAgentDefinition({ ...metadata, instructions: body });
}

export function parseArtifactDefinition(value: unknown): ArtifactDefinition {
	const root = requiredObject(value, "artifact");
	const schemaVersion = requiredText(
		root.schemaVersion,
		"artifact.schemaVersion",
	);
	if (schemaVersion !== schemas.artifact) {
		throw new IntentTestError(
			"UNSUPPORTED_SCHEMA",
			`Unsupported artifact schema: ${schemaVersion}`,
		);
	}
	if (root.contains !== undefined) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			"artifact.contains is not supported; use artifact.members",
		);
	}
	const idPrefix =
		root.idPrefix === undefined
			? undefined
			: requiredText(root.idPrefix, "artifact.idPrefix");
	if (idPrefix && !artifactIdPrefixPattern.test(idPrefix)) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			"artifact.idPrefix must be an uppercase prefix ending in -",
		);
	}
	return {
		schemaVersion,
		id: requiredText(root.id, "artifact.id"),
		kind: requiredText(root.kind, "artifact.kind"),
		...(idPrefix ? { idPrefix } : {}),
		members: optionalArtifactMembers(root.members, "artifact.members"),
	};
}

export function parseStageContractDefinition(
	value: unknown,
): StageContractDefinition {
	const root = requiredObject(value, "stage");
	const schemaVersion = requiredText(root.schemaVersion, "stage.schemaVersion");
	if (schemaVersion !== schemas.stage) {
		throw new IntentTestError(
			"UNSUPPORTED_SCHEMA",
			`Unsupported stage schema: ${schemaVersion}`,
		);
	}
	return {
		schemaVersion,
		id: requiredText(root.id, "stage.id"),
		tools: requiredIdentifierList(
			root.tools,
			"stage.tools",
			callableToolNamePattern,
		),
		input: requiredArtifactSlots(root.input, "stage.input"),
		candidateOutput: requiredArtifactSlots(
			root.candidateOutput,
			"stage.candidateOutput",
		),
		formalOutput: requiredArtifactSlots(
			root.formalOutput,
			"stage.formalOutput",
		),
	};
}

export function parseGateDefinition(value: unknown): GateDefinition {
	const root = requiredObject(value, "gate");
	const schemaVersion = requiredText(root.schemaVersion, "gate.schemaVersion");
	if (schemaVersion !== schemas.gate) {
		throw new IntentTestError(
			"UNSUPPORTED_SCHEMA",
			`Unsupported gate schema: ${schemaVersion}`,
		);
	}
	const rawCandidate = requiredObject(root.candidate, "gate.candidate");
	if (rawCandidate.requiredArtifacts !== undefined) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			"gate.candidate.requiredArtifacts must come from Artifact members",
		);
	}
	if (!Array.isArray(root.validators) || root.validators.length === 0) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			"gate.validators must not be empty",
		);
	}
	const approval = requiredObject(root.approval, "gate.approval");
	const apply = requiredObject(root.apply, "gate.apply");
	if (
		typeof approval.required !== "boolean" ||
		typeof apply.enabled !== "boolean"
	) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			"gate approval/apply flags must be boolean",
		);
	}
	return {
		schemaVersion,
		id: requiredText(root.id, "gate.id"),
		stage: requiredText(root.stage, "gate.stage"),
		candidate: {
			artifactRef: requiredText(
				rawCandidate.artifactRef,
				"gate.candidate.artifactRef",
			),
			kind: requiredText(rawCandidate.kind, "gate.candidate.kind"),
		},
		validators: root.validators.map((rawValidator, index) => ({
			id: requiredText(
				requiredObject(rawValidator, `gate.validators[${index}]`).id,
				`gate.validators[${index}].id`,
			),
		})),
		approval: { required: approval.required },
		apply: { enabled: apply.enabled },
	};
}

export async function loadWorkflowDefinition(
	workspaceRoot: string,
): Promise<LoadedWorkflow> {
	const content = await readWorkspaceText(workspaceRoot, workflowPath);
	return {
		definition: parseWorkflowDefinition(
			parseDefinitionYaml(content, workflowPath),
		),
		path: workflowPath,
		digest: sha256(content),
	};
}
