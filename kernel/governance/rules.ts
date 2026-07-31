import { validateArtifactInstance } from "../artifacts/instance-validator.ts";
import { KernelError } from "../core/errors.ts";
import type {
	ArtifactComponentDefinition,
	JsonObject,
	KernelRule,
	RuleContext,
	RuleResult,
} from "../core/types.ts";
import { sha256 } from "../persistence/run-store.ts";

const ruleVersion = "1.0.0";

function isObject(value: unknown): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function result(ruleRef: string, reasons: string[] = []): RuleResult {
	return {
		ruleRef,
		verified: reasons.length === 0,
		reasons,
	};
}

function componentEntities(
	draft: JsonObject,
	name: string,
	component: ArtifactComponentDefinition,
): JsonObject[] | undefined {
	const value = draft[name];
	if (component.type === "array") {
		return Array.isArray(value) && value.every(isObject)
			? (value as JsonObject[])
			: undefined;
	}
	return isObject(value) ? [value] : undefined;
}

function allObjects(value: unknown, output: JsonObject[] = []): JsonObject[] {
	if (Array.isArray(value)) {
		for (const item of value) allObjects(item, output);
		return output;
	}
	if (!isObject(value)) return output;
	output.push(value);
	for (const child of Object.values(value)) allObjects(child, output);
	return output;
}

function textArray(value: unknown): string[] | undefined {
	return Array.isArray(value) &&
		value.every((item) => typeof item === "string" && item.trim() !== "")
		? (value as string[])
		: undefined;
}

function assertConfigKeys(
	config: JsonObject | undefined,
	allowed: readonly string[],
	ruleRef: string,
): void {
	const unexpected = Object.keys(config ?? {}).find(
		(key) => !allowed.includes(key),
	);
	if (unexpected) {
		throw new KernelError(
			"INVALID_RULE_CONFIG",
			`${ruleRef} config contains unsupported field ${unexpected}`,
		);
	}
}

function assertNoConfig(config: JsonObject | undefined, ruleRef: string): void {
	if (config && Object.keys(config).length > 0) {
		throw new KernelError(
			"INVALID_RULE_CONFIG",
			`${ruleRef} does not accept config`,
		);
	}
}

function configList(
	config: JsonObject | undefined,
	key: string,
	ruleRef: string,
): string[] {
	const value = config?.[key];
	const parsed = textArray(value);
	if (
		!parsed ||
		parsed.length === 0 ||
		new Set(parsed).size !== parsed.length
	) {
		throw new KernelError(
			"INVALID_RULE_CONFIG",
			`${ruleRef} config.${key} must be a non-empty unique string array`,
		);
	}
	return parsed;
}

const schemaConformance: KernelRule = {
	ref: "kernel.rule/schema-conformance",
	version: ruleVersion,
	validateConfig(config) {
		assertNoConfig(config, this.ref);
	},
	evaluate({ draft, artifact }) {
		const validation = validateArtifactInstance(artifact, draft);
		return result(this.ref, validation.valid ? [] : validation.errors);
	},
};

const identityIntegrity: KernelRule = {
	ref: "kernel.rule/identity-integrity",
	version: ruleVersion,
	validateConfig(config) {
		assertNoConfig(config, this.ref);
	},
	evaluate({ draft, artifact }) {
		const reasons: string[] = [];
		const identities = new Map<string, string>();
		for (const [index, object] of allObjects(draft).entries()) {
			if (object.id === undefined) continue;
			if (typeof object.id !== "string" || object.id.trim() === "") {
				reasons.push("Nested id values must be non-empty strings");
				continue;
			}
			const location = `object[${index}]`;
			const previous = identities.get(object.id);
			if (previous) {
				reasons.push(
					`${location}.id duplicates identity ${object.id} from ${previous}`,
				);
			} else {
				identities.set(object.id, location);
			}
		}
		for (const [name, component] of Object.entries(artifact.components ?? {})) {
			const entities = componentEntities(draft, name, component);
			if (!entities) {
				continue;
			}
			const prefix = component.items?.idPrefix ?? component.idPrefix;
			for (const [index, entity] of entities.entries()) {
				const location =
					component.type === "array" ? `${name}[${index}]` : name;
				if (typeof entity.id !== "string" || entity.id.trim() === "") {
					reasons.push(`${location}.id must be a non-empty string`);
					continue;
				}
				if (prefix && !entity.id.startsWith(prefix)) {
					reasons.push(`${location}.id must start with ${prefix}`);
				}
			}
		}
		return result(this.ref, [...new Set(reasons)]);
	},
};

function sourceRefIsExternal(value: string, decisionIds: Set<string>): boolean {
	return (
		value === "input-intent" ||
		value === "intent-input" ||
		value.startsWith("input-intent#") ||
		value.startsWith("attachment/") ||
		value.startsWith("reference/") ||
		value.startsWith("confirmation/") ||
		value === "decision" ||
		value.startsWith("decision/") ||
		decisionIds.has(value)
	);
}

const referenceIntegrity: KernelRule = {
	ref: "kernel.rule/reference-integrity",
	version: ruleVersion,
	validateConfig(config) {
		assertNoConfig(config, this.ref);
	},
	evaluate({ draft }) {
		const reasons: string[] = [];
		const objects = allObjects(draft);
		const ids = new Set(
			objects
				.map(({ id }) => id)
				.filter(
					(id): id is string => typeof id === "string" && id.trim() !== "",
				),
		);
		const decisionIds = new Set(
			(Array.isArray(draft.decisions) ? draft.decisions : [])
				.filter(isObject)
				.map(({ id }) => id)
				.filter((id): id is string => typeof id === "string"),
		);
		const localSingleFields = ["intentRef"];
		const localArrayFields = [
			"affectedRefs",
			"appliesTo",
			"verifies",
			"verifiesRequirements",
		];
		for (const object of objects) {
			for (const field of localSingleFields) {
				const value = object[field];
				if (value === undefined) continue;
				if (typeof value !== "string" || !ids.has(value)) {
					reasons.push(`${field} references missing identity ${String(value)}`);
				}
			}
			for (const field of localArrayFields) {
				const value = object[field];
				if (value === undefined) continue;
				const refs = textArray(value);
				if (!refs) {
					reasons.push(`${field} must be a string array`);
					continue;
				}
				for (const ref of refs) {
					if (!ids.has(ref)) {
						reasons.push(`${field} references missing identity ${ref}`);
					}
				}
			}
			if (object.sourceRefs !== undefined) {
				const refs = textArray(object.sourceRefs);
				if (!refs) {
					reasons.push("sourceRefs must be a string array");
				} else {
					for (const ref of refs) {
						if (!ids.has(ref) && !sourceRefIsExternal(ref, decisionIds)) {
							reasons.push(`sourceRefs contains unresolved source ${ref}`);
						}
					}
				}
			}
		}
		return result(this.ref, [...new Set(reasons)]);
	},
};

function collectSources(
	subject: JsonObject,
	index: Map<string, JsonObject>,
	seen = new Set<JsonObject>(),
): Set<string> {
	const sources = new Set<string>();
	if (seen.has(subject)) return sources;
	seen.add(subject);
	for (const ref of textArray(subject.sourceRefs) ?? []) sources.add(ref);
	for (const field of ["verifies", "verifiesRequirements"]) {
		for (const ref of textArray(subject[field]) ?? []) {
			const target = index.get(ref);
			if (target) {
				for (const source of collectSources(target, index, seen)) {
					sources.add(source);
				}
			}
		}
	}
	for (const [key, value] of Object.entries(subject)) {
		if (
			key === "sourceRefs" ||
			key === "verifies" ||
			key === "verifiesRequirements"
		) {
			continue;
		}
		if (Array.isArray(value)) {
			for (const child of value.filter(isObject)) {
				for (const source of collectSources(child, index, seen)) {
					sources.add(source);
				}
			}
		}
	}
	return sources;
}

function sourceCategory(
	source: string,
	decisionIds: Set<string>,
): "input-intent" | "decision" | undefined {
	if (
		source === "input-intent" ||
		source === "intent-input" ||
		source.startsWith("input-intent#")
	) {
		return "input-intent";
	}
	if (
		source === "decision" ||
		source.startsWith("decision/") ||
		decisionIds.has(source)
	) {
		return "decision";
	}
	return undefined;
}

const traceability: KernelRule = {
	ref: "kernel.rule/traceability",
	version: ruleVersion,
	validateConfig(config) {
		assertConfigKeys(config, ["subjects", "sources"], this.ref);
		configList(config, "subjects", this.ref);
		configList(config, "sources", this.ref);
	},
	evaluate({ draft, config }) {
		const subjects = configList(config, "subjects", this.ref);
		const sources = configList(config, "sources", this.ref);
		const supportedSubjects = new Set(["feature", "context", "criterion"]);
		const supportedSources = new Set(["input-intent", "decision"]);
		if (subjects.some((subject) => !supportedSubjects.has(subject))) {
			throw new KernelError(
				"INVALID_RULE_CONFIG",
				`${this.ref} config.subjects contains an unsupported subject`,
			);
		}
		if (sources.some((source) => !supportedSources.has(source))) {
			throw new KernelError(
				"INVALID_RULE_CONFIG",
				`${this.ref} config.sources contains an unsupported source`,
			);
		}

		const objects = allObjects(draft);
		const index = new Map<string, JsonObject>();
		for (const object of objects) {
			if (typeof object.id === "string") index.set(object.id, object);
		}
		const decisionIds = new Set(
			(Array.isArray(draft.decisions) ? draft.decisions : [])
				.filter(isObject)
				.map(({ id }) => id)
				.filter((id): id is string => typeof id === "string"),
		);
		const selected: Array<{ label: string; value: JsonObject }> = [];
		if (subjects.includes("feature")) {
			for (const feature of (Array.isArray(draft.features)
				? draft.features
				: []
			).filter(isObject)) {
				selected.push({
					label: `feature ${String(feature.id)}`,
					value: feature,
				});
			}
		}
		if (subjects.includes("context")) {
			for (const context of (Array.isArray(draft.contexts)
				? draft.contexts
				: []
			).filter(isObject)) {
				selected.push({
					label: `context ${String(context.id)}`,
					value: context,
				});
			}
		}
		if (subjects.includes("criterion")) {
			for (const owner of [
				...(Array.isArray(draft.features) ? draft.features : []),
				...(Array.isArray(draft.contexts) ? draft.contexts : []),
			].filter(isObject)) {
				for (const field of ["acceptanceCriteria", "verificationCriteria"]) {
					for (const criterion of (Array.isArray(owner[field])
						? owner[field]
						: []
					).filter(isObject)) {
						selected.push({
							label: `criterion ${String(criterion.id)}`,
							value: criterion,
						});
					}
				}
			}
		}

		const allowed = new Set(sources);
		const reasons: string[] = [];
		for (const subject of selected) {
			const traceSources = collectSources(subject.value, index);
			const categories = [...traceSources]
				.map((source) => sourceCategory(source, decisionIds))
				.filter((value): value is "input-intent" | "decision" => !!value);
			if (!categories.some((category) => allowed.has(category))) {
				reasons.push(`${subject.label} cannot be traced to an allowed source`);
			}
		}
		return result(this.ref, reasons);
	},
};

function relationField(relation: string): string {
	const words = relation.split("-");
	if (words.some((word) => word.length === 0)) {
		throw new KernelError(
			"INVALID_RULE_CONFIG",
			`Invalid required relation ${relation}`,
		);
	}
	const singular = words
		.map((word, index) =>
			index === 0 ? word : `${word[0]?.toUpperCase()}${word.slice(1)}`,
		)
		.join("");
	if (singular === "acceptanceCriterion") return "acceptanceCriteria";
	if (singular === "verificationCriterion") return "verificationCriteria";
	return `${singular}s`;
}

const requiredRelations: KernelRule = {
	ref: "kernel.rule/required-relations",
	version: ruleVersion,
	validateConfig(config) {
		assertConfigKeys(config, ["requirements"], this.ref);
		if (
			!Array.isArray(config?.requirements) ||
			config.requirements.length === 0
		) {
			throw new KernelError(
				"INVALID_RULE_CONFIG",
				`${this.ref} config.requirements must be a non-empty array`,
			);
		}
		for (const [index, requirement] of config.requirements.entries()) {
			if (!isObject(requirement)) {
				throw new KernelError(
					"INVALID_RULE_CONFIG",
					`${this.ref} config.requirements[${index}] must be an object`,
				);
			}
			assertConfigKeys(
				requirement,
				["subject", "relation"],
				`${this.ref} config.requirements[${index}]`,
			);
		}
	},
	evaluate({ draft, config }) {
		if (
			!Array.isArray(config?.requirements) ||
			config.requirements.length === 0
		) {
			throw new KernelError(
				"INVALID_RULE_CONFIG",
				`${this.ref} config.requirements must be a non-empty array`,
			);
		}
		const reasons: string[] = [];
		for (const [index, rawRequirement] of config.requirements.entries()) {
			if (!isObject(rawRequirement)) {
				throw new KernelError(
					"INVALID_RULE_CONFIG",
					`${this.ref} config.requirements[${index}] must be an object`,
				);
			}
			if (
				typeof rawRequirement.subject !== "string" ||
				rawRequirement.subject.trim() === "" ||
				typeof rawRequirement.relation !== "string" ||
				rawRequirement.relation.trim() === ""
			) {
				throw new KernelError(
					"INVALID_RULE_CONFIG",
					`${this.ref} requirement ${index} needs subject and relation`,
				);
			}
			const collectionName =
				rawRequirement.subject === "context"
					? "contexts"
					: `${rawRequirement.subject}s`;
			const subjects = draft[collectionName];
			if (!Array.isArray(subjects)) {
				reasons.push(`${collectionName} is unavailable`);
				continue;
			}
			const field = relationField(rawRequirement.relation);
			for (const [subjectIndex, subject] of subjects.entries()) {
				if (!isObject(subject)) {
					reasons.push(`${collectionName}[${subjectIndex}] is not an object`);
					continue;
				}
				if (!Array.isArray(subject[field]) || subject[field].length === 0) {
					reasons.push(
						`${collectionName}[${subjectIndex}] requires ${rawRequirement.relation}`,
					);
				}
			}
		}
		return result(this.ref, reasons);
	},
};

export function createDefaultRuleRegistry(): Map<string, KernelRule> {
	return new Map(
		[
			schemaConformance,
			identityIntegrity,
			referenceIntegrity,
			traceability,
			requiredRelations,
		].map((rule) => [rule.ref, rule]),
	);
}

export function validateRuleRegistryForDefinition(
	rules: ReadonlyMap<string, KernelRule>,
	definitionRules: Array<{ ref: string; version: string; digest: string }>,
): void {
	for (const snapshot of definitionRules) {
		const rule = rules.get(snapshot.ref);
		if (
			!rule ||
			rule.version !== snapshot.version ||
			sha256(rule.evaluate.toString()) !== snapshot.digest
		) {
			throw new KernelError(
				"RUN_DEFINITION_RULE_MISMATCH",
				`Run Definition requires ${snapshot.ref}@${snapshot.version}`,
			);
		}
	}
}

export type { RuleContext };
