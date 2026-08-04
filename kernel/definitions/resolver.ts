import { basename, dirname } from "node:path";

import { validateArtifactSchemaDefinition } from "../artifacts/instance-validator.ts";
import {
	createDefaultBaseMergeContractRegistry,
	snapshotBaseMergeContract,
} from "../base/merge-contracts.ts";
import { errorMessage, KernelError } from "../core/errors.ts";
import type {
	AgentDefinition,
	ArtifactComponentDefinition,
	ArtifactDefinition,
	BaseMergeContract,
	GateDefinition,
	GateRuleBinding,
	JsonObject,
	KernelRule,
	LoadedDefinition,
	ResolvedRunDefinition,
	ResultContract,
	ResultFieldType,
	SkillDefinition,
	StageDefinition,
	StageStep,
	WorkflowDefinition,
} from "../core/types.ts";
import {
	readWorkspaceText,
	sha256,
	stableJson,
} from "../persistence/run-store.ts";
import { parseYaml } from "./yaml.ts";

const refPattern =
	/^(workflow|stage|artifact|gate|agent|base)\/([a-z][a-z0-9-]*)$/;
const identifierPattern = /^[a-z][a-z0-9-]*$/;
const resultFieldPattern = /^[a-z][a-zA-Z0-9]*$/;
const baseMergeContractRefPattern = /^(?:kernel|stage)\.base-merge\/[a-z][a-z0-9-]*$/;
const terminalTargets = new Set(["complete", "failed"]);
const resultTypes = new Set<ResultFieldType>([
	"boolean",
	"string",
	"number",
	"object",
	"array",
]);

export interface ParsedCondition {
	path: string[];
	expected: boolean | string | number | null;
}

function objectValue(value: unknown, label: string): JsonObject {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new KernelError("INVALID_DEFINITION", `${label} must be an object`);
	}
	return value as JsonObject;
}

function assertAllowedKeys(
	value: JsonObject,
	allowed: readonly string[],
	label: string,
): void {
	const unexpected = Object.keys(value).find((key) => !allowed.includes(key));
	if (unexpected) {
		throw new KernelError(
			"INVALID_DEFINITION",
			`${label} contains unsupported field ${unexpected}`,
		);
	}
}

function textValue(value: unknown, label: string): string {
	if (typeof value !== "string" || value.trim() === "") {
		throw new KernelError(
			"INVALID_DEFINITION",
			`${label} must be a non-empty string`,
		);
	}
	return value;
}

function optionalText(value: unknown, label: string): string | undefined {
	return value === undefined ? undefined : textValue(value, label);
}

function stringArray(value: unknown, label: string): string[] {
	if (
		!Array.isArray(value) ||
		value.some((item) => typeof item !== "string" || item.trim() === "")
	) {
		throw new KernelError(
			"INVALID_DEFINITION",
			`${label} must be a string array`,
		);
	}
	return value as string[];
}

function optionalStringArray(value: unknown, label: string): string[] {
	return value === undefined ? [] : stringArray(value, label);
}

function requireSchema(
	root: JsonObject,
	expected: string,
	label: string,
): void {
	if (root.schemaVersion !== expected) {
		throw new KernelError(
			"UNSUPPORTED_SCHEMA",
			`${label}.schemaVersion must be ${expected}`,
		);
	}
}

function parseRef(ref: string, expectedKind: string): string {
	const match = refPattern.exec(ref);
	if (!match || match[1] !== expectedKind) {
		throw new KernelError(
			"INVALID_RESOURCE_REF",
			`${ref} is not a ${expectedKind} reference`,
		);
	}
	return match[2] as string;
}

function parseResultContract(
	value: unknown,
	label: string,
): ResultContract | undefined {
	if (value === undefined) return undefined;
	const raw = objectValue(value, label);
	const entries = Object.entries(raw);
	if (entries.length === 0) {
		throw new KernelError("INVALID_DEFINITION", `${label} must not be empty`);
	}
	const contract: ResultContract = {};
	for (const [field, rawType] of entries) {
		if (
			!resultFieldPattern.test(field) ||
			typeof rawType !== "string" ||
			!resultTypes.has(rawType as ResultFieldType)
		) {
			throw new KernelError(
				"INVALID_DEFINITION",
				`${label}.${field} has an unsupported Result field type`,
			);
		}
		contract[field] = rawType as ResultFieldType;
	}
	return contract;
}

export function parseCondition(expression: string): ParsedCondition {
	const match =
		/^(?:result\.)?([a-zA-Z_][a-zA-Z0-9_.]*)\s*==\s*(true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')$/.exec(
			expression.trim(),
		);
	if (!match) {
		throw new KernelError(
			"INVALID_CONDITION",
			`Unsupported condition: ${expression}`,
		);
	}
	const rawLiteral = match[2] as string;
	let expected: boolean | string | number | null;
	if (rawLiteral === "true" || rawLiteral === "false") {
		expected = rawLiteral === "true";
	} else if (rawLiteral === "null") {
		expected = null;
	} else if (rawLiteral.startsWith('"')) {
		expected = JSON.parse(rawLiteral) as string;
	} else if (rawLiteral.startsWith("'")) {
		expected = rawLiteral
			.slice(1, -1)
			.replaceAll("\\'", "'")
			.replaceAll("\\\\", "\\");
	} else {
		expected = Number(rawLiteral);
	}
	return {
		path: (match[1] as string).split("."),
		expected,
	};
}

function expectedResultType(
	value: ParsedCondition["expected"],
): ResultFieldType {
	if (value === null) return "object";
	return typeof value as "boolean" | "string" | "number";
}

function parseWorkflow(value: unknown): WorkflowDefinition {
	const root = objectValue(value, "workflow");
	assertAllowedKeys(
		root,
		["schemaVersion", "id", "description", "stages", "sharedArtifacts"],
		"workflow",
	);
	requireSchema(root, "intent-loom.workflow/v1", "workflow");
	const id = textValue(root.id, "workflow.id");
	if (!identifierPattern.test(id)) {
		throw new KernelError("INVALID_DEFINITION", "workflow.id is not stable");
	}
	const stages = stringArray(root.stages, "workflow.stages");
	if (stages.length === 0) {
		throw new KernelError(
			"INVALID_DEFINITION",
			"workflow.stages must not be empty",
		);
	}
	for (const stageRef of stages) parseRef(stageRef, "stage");
	const sharedArtifacts =
		root.sharedArtifacts === undefined
			? undefined
			: (() => {
					if (!Array.isArray(root.sharedArtifacts)) {
						throw new KernelError(
							"INVALID_DEFINITION",
							"workflow.sharedArtifacts must be an array",
						);
					}
					const seenArtifacts = new Set<string>();
					return root.sharedArtifacts.map((rawSharedArtifact, index) => {
						const sharedArtifact = objectValue(
							rawSharedArtifact,
							`workflow.sharedArtifacts[${index}]`,
						);
						assertAllowedKeys(
							sharedArtifact,
							["artifactRef", "readableBy"],
							`workflow.sharedArtifacts[${index}]`,
						);
						const artifactRef = textValue(
							sharedArtifact.artifactRef,
							`workflow.sharedArtifacts[${index}].artifactRef`,
						);
						parseRef(artifactRef, "artifact");
						if (seenArtifacts.has(artifactRef)) {
							throw new KernelError(
								"INVALID_DEFINITION",
								`workflow.sharedArtifacts contains duplicate ${artifactRef}`,
							);
						}
						seenArtifacts.add(artifactRef);
						const readableBy = stringArray(
							sharedArtifact.readableBy,
							`workflow.sharedArtifacts[${index}].readableBy`,
						);
						for (const stageRef of readableBy) {
							parseRef(stageRef, "stage");
							if (!stages.includes(stageRef)) {
								throw new KernelError(
									"INVALID_DEFINITION",
									`workflow.sharedArtifacts[${index}] references Stage outside the Workflow`,
								);
							}
						}
						return { artifactRef, readableBy };
					});
				})();
	return {
		schemaVersion: "intent-loom.workflow/v1",
		id,
		...(optionalText(root.description, "workflow.description")
			? { description: root.description as string }
			: {}),
		stages,
		...(sharedArtifacts ? { sharedArtifacts } : {}),
	};
}

function parseArtifact(value: unknown): ArtifactDefinition {
	const root = objectValue(value, "artifact");
	assertAllowedKeys(
		root,
		[
			"schemaVersion",
			"id",
			"kind",
			"components",
			"instanceSchema",
			"instanceExample",
		],
		"artifact",
	);
	const schemaVersion = textValue(root.schemaVersion, "artifact.schemaVersion");
	const id = textValue(root.id, "artifact.id");
	const kind = textValue(root.kind, "artifact.kind");
	const rawComponents =
		root.components === undefined
			? undefined
			: objectValue(root.components, "artifact.components");
	const instanceSchema =
		root.instanceSchema === undefined
			? undefined
			: objectValue(root.instanceSchema, "artifact.instanceSchema");
	const instanceExample =
		root.instanceExample === undefined
			? undefined
			: objectValue(root.instanceExample, "artifact.instanceExample");
	let components: Record<string, ArtifactComponentDefinition> | undefined;
	if (rawComponents) {
		components = {};
		for (const [key, rawValue] of Object.entries(rawComponents)) {
			const raw = objectValue(rawValue, `artifact.components.${key}`);
			assertAllowedKeys(
				raw,
				["type", "kind", "idPrefix", "items"],
				`artifact.components.${key}`,
			);
			const type =
				raw.type === undefined
					? undefined
					: textValue(raw.type, `artifact.components.${key}.type`);
			if (type !== undefined && type !== "array") {
				throw new KernelError(
					"INVALID_DEFINITION",
					`artifact.components.${key}.type must be array when declared`,
				);
			}
			const items =
				raw.items === undefined
					? undefined
					: objectValue(raw.items, `artifact.components.${key}.items`);
			if (items) {
				assertAllowedKeys(
					items,
					["kind", "idPrefix"],
					`artifact.components.${key}.items`,
				);
			}
			const component: ArtifactComponentDefinition = {
				kind: textValue(
					raw.kind ?? items?.kind,
					`artifact.components.${key}.kind`,
				),
				...(type ? { type } : {}),
				...(optionalText(raw.idPrefix, `artifact.components.${key}.idPrefix`)
					? { idPrefix: raw.idPrefix as string }
					: {}),
				...(items
					? {
							items: {
								kind: textValue(
									items.kind,
									`artifact.components.${key}.items.kind`,
								),
								...(optionalText(
									items.idPrefix,
									`artifact.components.${key}.items.idPrefix`,
								)
									? { idPrefix: items.idPrefix as string }
									: {}),
							},
						}
					: {}),
			};
			components[key] = component;
		}
	}
	return {
		schemaVersion,
		id,
		kind,
		...(components ? { components } : {}),
		...(instanceSchema
			? { instanceSchema: structuredClone(instanceSchema) }
			: {}),
		...(instanceExample
			? { instanceExample: structuredClone(instanceExample) }
			: {}),
	};
}

function parseStage(value: unknown): StageDefinition {
	const root = objectValue(value, "stage");
	assertAllowedKeys(
		root,
		[
			"schemaVersion",
			"id",
			"description",
			"inputs",
			"outputs",
			"base",
			"baseDependencies",
			"controller",
			"startStep",
			"steps",
		],
		"stage",
	);
	requireSchema(root, "intent-loom.stage/v1", "stage");
	const stageId = textValue(root.id, "stage.id");
	if (!identifierPattern.test(stageId)) {
		throw new KernelError("INVALID_DEFINITION", "stage.id is not stable");
	}
	if (root.controller !== "kernel") {
		throw new KernelError(
			"INVALID_DEFINITION",
			"stage.controller must be kernel",
		);
	}
	const rawBase = objectValue(root.base, "stage.base");
	assertAllowedKeys(rawBase, ["ref", "mergeContractRef"], "stage.base");
	const baseRef = textValue(rawBase.ref, "stage.base.ref");
	const mergeContractRef = textValue(
		rawBase.mergeContractRef,
		"stage.base.mergeContractRef",
	);
	if (!baseMergeContractRefPattern.test(mergeContractRef)) {
		throw new KernelError(
			"INVALID_BASE_MERGE_CONTRACT",
			`Invalid Base merge contract reference ${mergeContractRef}`,
		);
	}
	const baseId = parseRef(baseRef, "base");
	if (baseId !== stageId) {
		throw new KernelError(
			"INVALID_BASE_OWNER",
			`Stage ${stageId} cannot own ${baseRef}; it may write only base/${stageId}`,
		);
	}
	const baseDependencies = optionalStringArray(
		root.baseDependencies,
		"stage.baseDependencies",
	);
	if (new Set(baseDependencies).size !== baseDependencies.length) {
		throw new KernelError(
			"INVALID_DEFINITION",
			"stage.baseDependencies must be unique",
		);
	}
	for (const dependency of baseDependencies) {
		parseRef(dependency, "base");
		if (dependency === baseRef) {
			throw new KernelError(
				"INVALID_BASE_DEPENDENCY",
				`Stage ${stageId} cannot declare its owned Base as a dependency`,
			);
		}
	}
	const parseSlots = (
		rawValue: unknown,
		label: string,
	): Record<string, { artifactRef: string }> => {
		const rawSlots = objectValue(rawValue, label);
		const slots: Record<string, { artifactRef: string }> = {};
		for (const [name, rawSlot] of Object.entries(rawSlots)) {
			if (!identifierPattern.test(name)) {
				throw new KernelError(
					"INVALID_DEFINITION",
					`${label} slot ${name} does not have a stable ID`,
				);
			}
			const slot = objectValue(rawSlot, `${label}.${name}`);
			assertAllowedKeys(slot, ["artifactRef"], `${label}.${name}`);
			const artifactRef = textValue(
				slot.artifactRef,
				`${label}.${name}.artifactRef`,
			);
			parseRef(artifactRef, "artifact");
			slots[name] = { artifactRef };
		}
		if (Object.keys(slots).length === 0) {
			throw new KernelError("INVALID_DEFINITION", `${label} must not be empty`);
		}
		return slots;
	};

	if (!Array.isArray(root.steps) || root.steps.length === 0) {
		throw new KernelError(
			"INVALID_DEFINITION",
			"stage.steps must be a non-empty array",
		);
	}
	const steps = root.steps.map((rawStep, index): StageStep => {
		const step = objectValue(rawStep, `stage.steps[${index}]`);
		const id = textValue(step.id, `stage.steps[${index}].id`);
		if (!identifierPattern.test(id)) {
			throw new KernelError(
				"INVALID_DEFINITION",
				`Step ${id} does not have a stable ID`,
			);
		}
		const type = textValue(step.type, `stage.steps.${id}.type`);
		const description = optionalText(
			step.description,
			`stage.steps.${id}.description`,
		);
		if (type !== "agent" && type !== "interaction" && type !== "gate") {
			throw new KernelError(
				"INVALID_DEFINITION",
				`Unsupported Step type ${type}`,
			);
		}
		const allowedStepKeys =
			type === "agent"
				? [
						"id",
						"type",
						"agentRef",
						"artifactOutputs",
						"interactionOutput",
						"clarificationOutput",
						"review",
						"conflictOutput",
						"description",
						"result",
						"next",
					]
				: type === "interaction"
					? ["id", "type", "requestFrom", "description", "result", "next"]
					: ["id", "type", "gateRef", "description", "result", "next"];
		assertAllowedKeys(step, allowedStepKeys, `stage.steps.${id}`);
		const common = {
			id,
			...(description ? { description } : {}),
			...(parseResultContract(step.result, `stage.steps.${id}.result`)
				? {
						result: parseResultContract(
							step.result,
							`stage.steps.${id}.result`,
						),
					}
				: {}),
			next: textValue(step.next, `stage.steps.${id}.next`),
		};
		if (type === "agent") {
			const artifactOutputs = stringArray(
				step.artifactOutputs ?? [],
				`stage.steps.${id}.artifactOutputs`,
			);
			if (new Set(artifactOutputs).size !== artifactOutputs.length) {
				throw new KernelError(
					"INVALID_DEFINITION",
					`Agent Step ${id} artifactOutputs must be unique`,
				);
			}
			if (artifactOutputs.length === 0 && !common.result) {
				throw new KernelError(
					"INVALID_DEFINITION",
					`Agent Step ${id} must declare artifactOutputs or a Result`,
				);
			}
			let interactionOutput: { requiredWhen?: string } | undefined;
			if (step.interactionOutput !== undefined) {
				const rawInteractionOutput = objectValue(
					step.interactionOutput,
					`stage.steps.${id}.interactionOutput`,
				);
				assertAllowedKeys(
					rawInteractionOutput,
					["requiredWhen"],
					`stage.steps.${id}.interactionOutput`,
				);
				interactionOutput = {
					...(optionalText(
						rawInteractionOutput.requiredWhen,
						`stage.steps.${id}.interactionOutput.requiredWhen`,
					)
						? {
								requiredWhen: rawInteractionOutput.requiredWhen as string,
							}
						: {}),
				};
			}
			let clarificationOutput: { resume: string } | undefined;
			if (step.clarificationOutput !== undefined) {
				const rawClarificationOutput = objectValue(
					step.clarificationOutput,
					`stage.steps.${id}.clarificationOutput`,
				);
				assertAllowedKeys(
					rawClarificationOutput,
					["resume"],
					`stage.steps.${id}.clarificationOutput`,
				);
				clarificationOutput = {
					resume: textValue(
						rawClarificationOutput.resume,
						`stage.steps.${id}.clarificationOutput.resume`,
					),
				};
			}
			let review: import("../core/types.ts").ReviewRouting | undefined;
			if (step.review !== undefined) {
				const rawReview = objectValue(step.review, `stage.steps.${id}.review`);
				assertAllowedKeys(
					rawReview,
					["accepted", "needsRevision"],
					`stage.steps.${id}.review`,
				);
				if (
					!common.result?.reviewDisposition ||
					common.result.reviewDisposition !== "string"
				) {
					throw new KernelError(
						"INVALID_REVIEW_ROUTING",
						`Agent Step ${id} review requires a string Result field reviewDisposition`,
					);
				}
				if (interactionOutput) {
					throw new KernelError(
						"INVALID_REVIEW_ROUTING",
						`Agent Step ${id} review must use clarificationOutput instead of interactionOutput`,
					);
				}
				const accepted = textValue(
					rawReview.accepted,
					`stage.steps.${id}.review.accepted`,
				);
				const needsRevision = optionalText(
					rawReview.needsRevision,
					`stage.steps.${id}.review.needsRevision`,
				);
				review = {
					accepted,
					...(needsRevision ? { needsRevision } : {}),
				};
			} else if (clarificationOutput) {
				throw new KernelError(
					"INVALID_REVIEW_ROUTING",
					`Agent Step ${id} clarificationOutput requires a review declaration`,
				);
			}
			let conflictOutput: { enabled: true } | undefined;
			if (step.conflictOutput !== undefined) {
				const rawConflictOutput = objectValue(
					step.conflictOutput,
					`stage.steps.${id}.conflictOutput`,
				);
				assertAllowedKeys(
					rawConflictOutput,
					["enabled"],
					`stage.steps.${id}.conflictOutput`,
				);
				if (rawConflictOutput.enabled !== true) {
					throw new KernelError(
						"INVALID_CONFLICT_ROUTING",
						`Agent Step ${id} conflictOutput.enabled must be true`,
					);
				}
				if (!review || baseDependencies.length === 0) {
					throw new KernelError(
						"INVALID_CONFLICT_ROUTING",
						`Agent Step ${id} conflictOutput requires Review routing and a declared Base dependency`,
					);
				}
				conflictOutput = { enabled: true };
			}
			return {
				...common,
				type,
				agentRef: textValue(step.agentRef, `stage.steps.${id}.agentRef`),
				artifactOutputs,
				...(interactionOutput ? { interactionOutput } : {}),
				...(clarificationOutput ? { clarificationOutput } : {}),
				...(review ? { review } : {}),
				...(conflictOutput ? { conflictOutput } : {}),
			};
		}
		if (type === "gate") {
			return {
				...common,
				type,
				gateRef: textValue(step.gateRef, `stage.steps.${id}.gateRef`),
			};
		}
		return {
			...common,
			type,
			requestFrom: textValue(step.requestFrom, `stage.steps.${id}.requestFrom`),
		};
	});
	const ids = steps.map(({ id }) => id);
	if (new Set(ids).size !== ids.length) {
		throw new KernelError(
			"INVALID_DEFINITION",
			"stage.steps must use unique IDs",
		);
	}
	return {
		schemaVersion: "intent-loom.stage/v1",
		id: stageId,
		...(optionalText(root.description, "stage.description")
			? { description: root.description as string }
			: {}),
		inputs: parseSlots(root.inputs, "stage.inputs"),
		outputs: parseSlots(root.outputs, "stage.outputs"),
		base: { ref: baseRef, mergeContractRef },
		baseDependencies,
		controller: "kernel",
		startStep: textValue(root.startStep, "stage.startStep"),
		steps,
	};
}

function parseGate(value: unknown): GateDefinition {
	const root = objectValue(value, "gate");
	assertAllowedKeys(
		root,
		["schemaVersion", "id", "description", "appliesTo", "rules"],
		"gate",
	);
	requireSchema(root, "intent-loom.gate/v2", "gate");
	const appliesTo = objectValue(root.appliesTo, "gate.appliesTo");
	assertAllowedKeys(appliesTo, ["stageRef", "output"], "gate.appliesTo");
	if (!Array.isArray(root.rules) || root.rules.length === 0) {
		throw new KernelError(
			"INVALID_DEFINITION",
			"gate.rules must be a non-empty array",
		);
	}
	const rules = root.rules.map((rawRule, index): GateRuleBinding => {
		const rule = objectValue(rawRule, `gate.rules[${index}]`);
		assertAllowedKeys(rule, ["ruleRef", "config"], `gate.rules[${index}]`);
		return {
			ruleRef: textValue(rule.ruleRef, `gate.rules[${index}].ruleRef`),
			...(rule.config === undefined
				? {}
				: {
						config: objectValue(rule.config, `gate.rules[${index}].config`),
					}),
		};
	});
	return {
		schemaVersion: "intent-loom.gate/v2",
		id: textValue(root.id, "gate.id"),
		...(optionalText(root.description, "gate.description")
			? { description: root.description as string }
			: {}),
		appliesTo: {
			stageRef: textValue(appliesTo.stageRef, "gate.appliesTo.stageRef"),
			output: textValue(appliesTo.output, "gate.appliesTo.output"),
		},
		rules,
	};
}

function parseAgentMarkdown(content: string, path: string): AgentDefinition {
	const source = content.startsWith("\uFEFF") ? content.slice(1) : content;
	const match =
		/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(source);
	if (!match) {
		throw new KernelError(
			"INVALID_FRONT_MATTER",
			`${path} must contain YAML front matter`,
		);
	}
	let metadata: JsonObject;
	try {
		metadata = objectValue(parseYaml(match[1] as string), `${path} metadata`);
	} catch (error) {
		if (error instanceof KernelError) throw error;
		throw new KernelError("INVALID_YAML", `${path}: ${errorMessage(error)}`, {
			cause: error,
		});
	}
	const instructions = textValue(match[2]?.trim(), `${path} instructions`);
	assertAllowedKeys(
		metadata,
		["name", "description", "skills", "tools"],
		`${path} metadata`,
	);
	return {
		name: textValue(metadata.name, `${path} name`),
		description: textValue(metadata.description, `${path} description`),
		skills: optionalStringArray(metadata.skills, `${path} skills`),
		// Tool dependency resolution is deliberately outside the Kernel MVP.
		tools: optionalStringArray(metadata.tools, `${path} tools`),
		instructions,
	};
}

function parseSkillMarkdown(content: string, path: string): SkillDefinition {
	const source = content.startsWith("\uFEFF") ? content.slice(1) : content;
	const match =
		/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(source);
	if (!match) {
		throw new KernelError(
			"INVALID_FRONT_MATTER",
			`${path} must contain YAML front matter`,
		);
	}
	let metadata: JsonObject;
	try {
		metadata = objectValue(parseYaml(match[1] as string), `${path} metadata`);
	} catch (error) {
		if (error instanceof KernelError) throw error;
		throw new KernelError("INVALID_YAML", `${path}: ${errorMessage(error)}`, {
			cause: error,
		});
	}
	assertAllowedKeys(metadata, ["name", "description"], `${path} metadata`);
	return {
		name: textValue(metadata.name, `${path} name`),
		description: textValue(metadata.description, `${path} description`),
		instructions: textValue(match[2]?.trim(), `${path} instructions`),
	};
}

function stepTargets(step: StageStep, stageStartStep: string): string[] {
	if (step.type === "agent" && step.review) {
		return [
			step.review.accepted,
			...([step.review.needsRevision, step.clarificationOutput?.resume].filter(
				Boolean,
			) as string[]),
			step.next,
		];
	}
	if (step.type === "gate") {
		return [step.next, stageStartStep];
	}
	return [step.next];
}

function predecessors(stage: StageDefinition): Map<string, Set<string>> {
	const result = new Map(stage.steps.map(({ id }) => [id, new Set<string>()]));
	for (const step of stage.steps) {
		for (const target of stepTargets(step, stage.startStep)) {
			result.get(target)?.add(step.id);
		}
	}
	return result;
}

function reachableSteps(stage: StageDefinition): Set<string> {
	const byId = new Map(stage.steps.map((step) => [step.id, step]));
	const reached = new Set<string>();
	const pending = [stage.startStep];
	while (pending.length > 0) {
		const id = pending.pop() as string;
		if (reached.has(id) || terminalTargets.has(id)) continue;
		reached.add(id);
		const step = byId.get(id);
		if (step) pending.push(...stepTargets(step, stage.startStep));
	}
	return reached;
}

function dominators(stage: StageDefinition): Map<string, Set<string>> {
	const ids = stage.steps.map(({ id }) => id);
	const all = new Set(ids);
	const incoming = predecessors(stage);
	const dom = new Map<string, Set<string>>();
	for (const id of ids) {
		dom.set(id, id === stage.startStep ? new Set([id]) : new Set(all));
	}
	let changed = true;
	while (changed) {
		changed = false;
		for (const id of ids) {
			if (id === stage.startStep) continue;
			const prior = [...(incoming.get(id) ?? [])];
			let next =
				prior.length === 0
					? new Set<string>()
					: new Set(dom.get(prior[0] as string));
			for (const predecessor of prior.slice(1)) {
				const predecessorDom = dom.get(predecessor) ?? new Set();
				next = new Set(
					[...next].filter((candidate) => predecessorDom.has(candidate)),
				);
			}
			next.add(id);
			const current = dom.get(id) as Set<string>;
			if (
				current.size !== next.size ||
				[...current].some((candidate) => !next.has(candidate))
			) {
				dom.set(id, next);
				changed = true;
			}
		}
	}
	return dom;
}

export function validateStageGraph(stage: StageDefinition): void {
	const byId = new Map(stage.steps.map((step) => [step.id, step]));
	if (!byId.has(stage.startStep)) {
		throw new KernelError(
			"INVALID_STEP_TARGET",
			`startStep ${stage.startStep} does not exist`,
		);
	}
	for (const step of stage.steps) {
		if (step.type === "agent") {
			for (const slot of step.artifactOutputs) {
				if (!stage.outputs[slot]) {
					throw new KernelError(
						"INVALID_ARTIFACT_OUTPUT",
						`Agent Step ${step.id} references missing Stage output ${slot}`,
					);
				}
			}
			if (step.interactionOutput?.requiredWhen) {
				if (!step.result) {
					throw new KernelError(
						"INVALID_INTERACTION_OUTPUT",
						`Agent Step ${step.id} interactionOutput.requiredWhen requires a Result contract`,
					);
				}
				const condition = parseCondition(step.interactionOutput.requiredWhen);
				const topField = condition.path[0] as string;
				const declaredType = step.result[topField];
				if (!declaredType) {
					throw new KernelError(
						"INVALID_INTERACTION_OUTPUT",
						`Agent Step ${step.id} interactionOutput reads undeclared Result field ${topField}`,
					);
				}
				if (
					condition.expected !== null &&
					declaredType !== expectedResultType(condition.expected)
				) {
					throw new KernelError(
						"INVALID_INTERACTION_OUTPUT",
						`Agent Step ${step.id} interactionOutput compares ${topField} with an incompatible value`,
					);
				}
			}
		}
		for (const target of stepTargets(step, stage.startStep)) {
			if (!byId.has(target) && !terminalTargets.has(target)) {
				throw new KernelError(
					"INVALID_STEP_TARGET",
					`Step ${step.id} targets missing Step ${target}`,
				);
			}
		}
		if (step.type !== "gate" && step.next === "complete") {
			throw new KernelError(
				"GATE_BYPASS",
				`Step ${step.id} cannot directly reach complete`,
			);
		}
	}

	for (const slot of Object.keys(stage.outputs)) {
		if (
			!stage.steps.some(
				(step) => step.type === "agent" && step.artifactOutputs.includes(slot),
			)
		) {
			throw new KernelError(
				"INVALID_ARTIFACT_OUTPUT",
				`Stage output ${slot} has no producing Agent Step`,
			);
		}
	}

	const reached = reachableSteps(stage);
	const unreachable = stage.steps.find(({ id }) => !reached.has(id));
	if (unreachable) {
		throw new KernelError(
			"UNREACHABLE_STEP",
			`Step ${unreachable.id} is unreachable from startStep`,
		);
	}

	const dom = dominators(stage);
	for (const step of stage.steps) {
		if (step.type !== "interaction") continue;
		const source = byId.get(step.requestFrom);
		if (
			source?.type !== "agent" ||
			!source.interactionOutput ||
			!dom.get(step.id)?.has(source.id)
		) {
			throw new KernelError(
				"INVALID_INTERACTION_SOURCE",
				`Interaction Step ${step.id} must read a guaranteed prior Agent Interaction output`,
			);
		}
	}
}

async function loadYaml<T>(
	workspaceRoot: string,
	path: string,
	ref: string,
	parseDefinition: (value: unknown) => T,
): Promise<LoadedDefinition<T>> {
	const content = await readWorkspaceText(workspaceRoot, path);
	let raw: unknown;
	try {
		raw = parseYaml(content);
	} catch (error) {
		throw new KernelError("INVALID_YAML", `${path}: ${errorMessage(error)}`, {
			cause: error,
		});
	}
	return {
		ref,
		path,
		digest: sha256(content),
		definition: parseDefinition(raw),
	};
}

async function loadAgent(
	workspaceRoot: string,
	ref: string,
): Promise<LoadedDefinition<AgentDefinition>> {
	const id = parseRef(ref, "agent");
	const path = `agents/${id}.md`;
	const content = await readWorkspaceText(workspaceRoot, path);
	const definition = parseAgentMarkdown(content, path);
	if (definition.name !== id || basename(path, ".md") !== id) {
		throw new KernelError(
			"IDENTITY_MISMATCH",
			`Agent ${ref} does not match declared name ${definition.name}`,
		);
	}
	return { ref, path, digest: sha256(content), definition };
}

async function loadSkill(
	workspaceRoot: string,
	id: string,
): Promise<LoadedDefinition<SkillDefinition>> {
	if (!identifierPattern.test(id)) {
		throw new KernelError("INVALID_RESOURCE_REF", `Skill ${id} is not stable`);
	}
	const path = `skills/${id}/SKILL.md`;
	const content = await readWorkspaceText(workspaceRoot, path);
	const definition = parseSkillMarkdown(content, path);
	if (definition.name !== id) {
		throw new KernelError(
			"IDENTITY_MISMATCH",
			`Skill ${id} does not match declared name ${definition.name}`,
		);
	}
	return { ref: `skill/${id}`, path, digest: sha256(content), definition };
}

function assertIdentity(
	loaded: LoadedDefinition<{ id: string }>,
	expectedKind: string,
): void {
	const expectedId = parseRef(loaded.ref, expectedKind);
	if (loaded.definition.id !== expectedId) {
		throw new KernelError(
			"IDENTITY_MISMATCH",
			`${loaded.ref} resolves to declaration ID ${loaded.definition.id}`,
		);
	}
}

export class Resolver {
	readonly workspaceRoot: string;
	readonly rules: ReadonlyMap<string, KernelRule>;
	readonly baseMergeContracts: ReadonlyMap<string, BaseMergeContract>;

	constructor(
		workspaceRoot: string,
		rules: ReadonlyMap<string, KernelRule>,
		baseMergeContracts: ReadonlyMap<
			string,
			BaseMergeContract
		> = createDefaultBaseMergeContractRegistry(),
	) {
		this.workspaceRoot = workspaceRoot;
		this.rules = rules;
		this.baseMergeContracts = baseMergeContracts;
	}

	async resolve(
		workflowRef: string,
		stageIndex = 0,
	): Promise<ResolvedRunDefinition> {
		const workflowId = parseRef(workflowRef, "workflow");
		const workflow = await loadYaml(
			this.workspaceRoot,
			`workflows/${workflowId}.yaml`,
			workflowRef,
			parseWorkflow,
		);
		assertIdentity(workflow, "workflow");

		if (
			!Number.isSafeInteger(stageIndex) ||
			stageIndex < 0 ||
			stageIndex >= workflow.definition.stages.length
		) {
			throw new KernelError(
				"INVALID_STAGE_INPUT",
				`Workflow ${workflowRef} has no Stage at index ${stageIndex}`,
			);
		}
		const stageRef = workflow.definition.stages[stageIndex] as string;
		const stageId = parseRef(stageRef, "stage");
		const stagePath = `workflows/stages/${stageId}/${stageId}.yaml`;
		const stage = await loadYaml(
			this.workspaceRoot,
			stagePath,
			stageRef,
			parseStage,
		);
		assertIdentity(stage, "stage");
		validateStageGraph(stage.definition);
		for (const dependency of stage.definition.baseDependencies) {
			const ownerStageRef = `stage/${parseRef(dependency, "base")}`;
			const ownerStageIndex = workflow.definition.stages.indexOf(ownerStageRef);
			if (ownerStageIndex < 0 || ownerStageIndex >= stageIndex) {
				throw new KernelError(
					"INVALID_BASE_DEPENDENCY",
					`Stage ${stageRef} Base dependency ${dependency} must be owned by an earlier Workflow Stage`,
				);
			}
		}
		const baseMergeContract = this.baseMergeContracts.get(
			stage.definition.base.mergeContractRef,
		);
		if (!baseMergeContract) {
			throw new KernelError(
				"UNKNOWN_BASE_MERGE_CONTRACT",
				`Stage ${stageRef} references unavailable Base merge contract ${stage.definition.base.mergeContractRef}`,
			);
		}

		const artifactRefs = new Set([
			...Object.values(stage.definition.inputs).map(
				({ artifactRef }) => artifactRef,
			),
			...Object.values(stage.definition.outputs).map(
				({ artifactRef }) => artifactRef,
			),
		]);
		const artifacts: Record<string, LoadedDefinition<ArtifactDefinition>> = {};
		for (const artifactRef of artifactRefs) {
			const artifactId = parseRef(artifactRef, "artifact");
			const loaded = await loadYaml(
				this.workspaceRoot,
				`${dirname(stagePath)}/artifacts/${artifactId}.yaml`,
				artifactRef,
				parseArtifact,
			);
			assertIdentity(loaded, "artifact");
			artifacts[artifactRef] = loaded;
		}
		for (const [slot, { artifactRef }] of Object.entries(
			stage.definition.outputs,
		)) {
			const artifact = artifacts[artifactRef]?.definition;
			if (!artifact) {
				throw new KernelError(
					"RUN_DEFINITION_MISMATCH",
					`Stage output ${slot} Artifact ${artifactRef} is unavailable`,
				);
			}
			validateArtifactSchemaDefinition(
				artifact,
				`Stage output ${slot} Artifact ${artifactRef}`,
			);
		}

		const gateRefs = [
			...new Set(
				stage.definition.steps
					.filter((step) => step.type === "gate")
					.map((step) => step.gateRef),
			),
		];
		if (gateRefs.length === 0) {
			throw new KernelError(
				"UNSUPPORTED_STAGE",
				"Kernel requires at least one Gate resource",
			);
		}
		const gates: Record<string, LoadedDefinition<GateDefinition>> = {};
		const gateRefsByOutput = new Map<string, string>();
		for (const gateRef of gateRefs) {
			const gateId = parseRef(gateRef, "gate");
			const gate = await loadYaml(
				this.workspaceRoot,
				`${dirname(stagePath)}/gates/${gateId}.yaml`,
				gateRef,
				parseGate,
			);
			assertIdentity(gate, "gate");
			const output = gate.definition.appliesTo.output;
			if (
				gate.definition.appliesTo.stageRef !== stageRef ||
				!stage.definition.outputs[output]
			) {
				throw new KernelError(
					"INVALID_GATE_BINDING",
					`${gateRef} does not apply to a resolved Stage output`,
				);
			}
			const existingGate = gateRefsByOutput.get(output);
			if (existingGate) {
				throw new KernelError(
					"INVALID_GATE_BINDING",
					`Stage output ${output} is governed by both ${existingGate} and ${gateRef}`,
				);
			}
			gateRefsByOutput.set(output, gateRef);
			gates[gateRef] = gate;
		}
		for (const output of Object.keys(stage.definition.outputs)) {
			if (!gateRefsByOutput.has(output)) {
				throw new KernelError(
					"INVALID_GATE_BINDING",
					`Stage output ${output} has no Gate`,
				);
			}
		}

		const agents: Record<string, LoadedDefinition<AgentDefinition>> = {};
		for (const agentRef of new Set(
			stage.definition.steps
				.filter((step) => step.type === "agent")
				.map((step) => step.agentRef),
		)) {
			agents[agentRef] = await loadAgent(this.workspaceRoot, agentRef);
		}
		const skills: Record<string, LoadedDefinition<SkillDefinition>> = {};
		for (const skillId of new Set(
			Object.values(agents).flatMap(({ definition }) => definition.skills),
		)) {
			skills[skillId] = await loadSkill(this.workspaceRoot, skillId);
		}

		const ruleRefs = [
			...new Set(
				Object.values(gates).flatMap(({ definition }) =>
					definition.rules.map(({ ruleRef }) => ruleRef),
				),
			),
		];
		const ruleSnapshots = ruleRefs.map((ruleRef) => {
			const rule = this.rules.get(ruleRef);
			if (!rule) {
				throw new KernelError(
					"UNKNOWN_RULE",
					`Resolved Gate references unregistered Rule ${ruleRef}`,
				);
			}
			return {
				ref: rule.ref,
				version: rule.version,
				digest: sha256(rule.evaluate.toString()),
			};
		});
		for (const { definition: gate } of Object.values(gates)) {
			for (const binding of gate.rules) {
				const rule = this.rules.get(binding.ruleRef);
				if (!rule) continue;
				rule.validateConfig?.(binding.config);
			}
		}

		const fixedResources = {
			stageIndex,
			workflow,
			stage,
			artifacts,
			gates,
			agents,
			skills,
			rules: ruleSnapshots,
			baseMergeContract: snapshotBaseMergeContract(baseMergeContract),
		};
		return {
			schemaVersion: "intent-loom.run-definition/v2",
			id: sha256(stableJson(fixedResources)),
			createdAt: new Date().toISOString(),
			...fixedResources,
		};
	}
}
