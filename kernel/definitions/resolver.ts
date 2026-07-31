import { basename, dirname } from "node:path";

import { validateArtifactSchemaDefinition } from "../artifacts/instance-validator.ts";
import { errorMessage, KernelError } from "../core/errors.ts";
import type {
	AgentDefinition,
	ArtifactComponentDefinition,
	ArtifactDefinition,
	GateDefinition,
	GateRuleBinding,
	JsonObject,
	KernelRule,
	LoadedDefinition,
	ResultContract,
	ResultFieldType,
	RunDefinition,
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

const refPattern = /^(workflow|stage|artifact|gate|agent)\/([a-z][a-z0-9-]*)$/;
const identifierPattern = /^[a-z][a-z0-9-]*$/;
const resultFieldPattern = /^[a-z][a-zA-Z0-9]*$/;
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
			`Unsupported Decision condition: ${expression}`,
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
	if (stages.length !== 1) {
		throw new KernelError(
			"UNSUPPORTED_WORKFLOW",
			"Kernel MVP supports exactly one linear Stage",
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
			"controller",
			"startStep",
			"steps",
		],
		"stage",
	);
	requireSchema(root, "intent-loom.stage/v1", "stage");
	if (root.controller !== "kernel") {
		throw new KernelError(
			"INVALID_DEFINITION",
			"stage.controller must be kernel",
		);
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
		if (type === "decision") {
			assertAllowedKeys(
				step,
				["id", "type", "sourceStep", "cases", "default"],
				`stage.steps.${id}`,
			);
			if (!Array.isArray(step.cases) || step.cases.length === 0) {
				throw new KernelError(
					"INVALID_DEFINITION",
					`Decision Step ${id} must declare cases`,
				);
			}
			return {
				id,
				type,
				sourceStep: textValue(step.sourceStep, `stage.steps.${id}.sourceStep`),
				cases: step.cases.map((rawCase, caseIndex) => {
					const decisionCase = objectValue(
						rawCase,
						`stage.steps.${id}.cases[${caseIndex}]`,
					);
					assertAllowedKeys(
						decisionCase,
						["when", "next"],
						`stage.steps.${id}.cases[${caseIndex}]`,
					);
					return {
						when: textValue(
							decisionCase.when,
							`stage.steps.${id}.cases[${caseIndex}].when`,
						),
						next: textValue(
							decisionCase.next,
							`stage.steps.${id}.cases[${caseIndex}].next`,
						),
					};
				}),
				default: textValue(step.default, `stage.steps.${id}.default`),
			};
		}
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
						"description",
						"result",
						"next",
						"onFailure",
					]
				: type === "interaction"
					? [
							"id",
							"type",
							"requestFrom",
							"description",
							"result",
							"next",
							"onFailure",
						]
					: [
							"id",
							"type",
							"gateRef",
							"description",
							"result",
							"next",
							"onFailure",
						];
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
			onFailure: textValue(step.onFailure, `stage.steps.${id}.onFailure`),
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
			return {
				...common,
				type,
				agentRef: textValue(step.agentRef, `stage.steps.${id}.agentRef`),
				artifactOutputs,
				...(interactionOutput ? { interactionOutput } : {}),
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
		id: textValue(root.id, "stage.id"),
		...(optionalText(root.description, "stage.description")
			? { description: root.description as string }
			: {}),
		inputs: parseSlots(root.inputs, "stage.inputs"),
		outputs: parseSlots(root.outputs, "stage.outputs"),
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

function stepTargets(step: StageStep): string[] {
	if (step.type === "decision") {
		return [...step.cases.map(({ next }) => next), step.default];
	}
	return [step.next, step.onFailure];
}

function predecessors(stage: StageDefinition): Map<string, Set<string>> {
	const result = new Map(stage.steps.map(({ id }) => [id, new Set<string>()]));
	for (const step of stage.steps) {
		for (const target of stepTargets(step)) {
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
		if (step) pending.push(...stepTargets(step));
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
		for (const target of stepTargets(step)) {
			if (!byId.has(target) && !terminalTargets.has(target)) {
				throw new KernelError(
					"INVALID_STEP_TARGET",
					`Step ${step.id} targets missing Step ${target}`,
				);
			}
		}
		if (step.type !== "decision" && step.next === "complete") {
			throw new KernelError(
				"GATE_BYPASS",
				`Step ${step.id} cannot directly reach complete`,
			);
		}
		if (step.type !== "decision" && step.onFailure === "complete") {
			throw new KernelError(
				"GATE_BYPASS",
				`Step ${step.id} cannot reach complete after failure`,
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
	for (const step of stage.steps) {
		if (step.type !== "decision") continue;
		const source = byId.get(step.sourceStep);
		if (!source) {
			throw new KernelError(
				"INVALID_DECISION_SOURCE",
				`Decision Step ${step.id} references missing source ${step.sourceStep}`,
			);
		}
		if (
			source.type === "decision" ||
			!source.result ||
			!dom.get(step.id)?.has(source.id)
		) {
			throw new KernelError(
				"INVALID_DECISION_SOURCE",
				`Decision Step ${step.id} source ${source.id} is not a guaranteed prior Result`,
			);
		}
		for (const decisionCase of step.cases) {
			const condition = parseCondition(decisionCase.when);
			const topField = condition.path[0] as string;
			const declaredType = source.result[topField];
			if (!declaredType) {
				throw new KernelError(
					"INVALID_CONDITION",
					`Decision Step ${step.id} reads undeclared Result field ${topField}`,
				);
			}
			if (
				condition.expected !== null &&
				declaredType !== expectedResultType(condition.expected)
			) {
				throw new KernelError(
					"INVALID_CONDITION",
					`Decision Step ${step.id} compares ${topField} with an incompatible value`,
				);
			}
			if (decisionCase.next === "complete") {
				if (
					source.type !== "gate" ||
					condition.path.join(".") !== "verified" ||
					condition.expected !== true
				) {
					throw new KernelError(
						"GATE_BYPASS",
						`Decision Step ${step.id} may complete only from verified == true on a Gate Result`,
					);
				}
			}
		}
		if (step.default === "complete") {
			throw new KernelError(
				"GATE_BYPASS",
				`Decision Step ${step.id} cannot use complete as its default`,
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

	constructor(workspaceRoot: string, rules: ReadonlyMap<string, KernelRule>) {
		this.workspaceRoot = workspaceRoot;
		this.rules = rules;
	}

	async resolve(workflowRef: string): Promise<RunDefinition> {
		const workflowId = parseRef(workflowRef, "workflow");
		const workflow = await loadYaml(
			this.workspaceRoot,
			`workflows/${workflowId}.yaml`,
			workflowRef,
			parseWorkflow,
		);
		assertIdentity(workflow, "workflow");

		const stageRef = workflow.definition.stages[0] as string;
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
			workflow,
			stage,
			artifacts,
			gates,
			agents,
			skills,
			rules: ruleSnapshots,
		};
		return {
			schemaVersion: "intent-loom.run-definition/v2",
			id: sha256(stableJson(fixedResources)),
			createdAt: new Date().toISOString(),
			...fixedResources,
		};
	}
}
