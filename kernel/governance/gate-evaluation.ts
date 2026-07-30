import { IntentTestError } from "../contracts/errors.ts";
import type {
	ArtifactDefinition,
	CollaborationState,
	GateDefinition,
	GateResult,
	LoadedResource,
	RecordValue,
	SpecificationReviewReceipt,
	ValidatorResult,
} from "../contracts/types.ts";
import { schemas } from "../contracts/types.ts";
import { sha256 } from "../execution/execution-store.ts";
import { parseYaml } from "../serialization/yaml.ts";

export interface GateEvaluationInput {
	executionId: string;
	stage: string;
	request: RecordValue;
	candidateContent: string;
	gate: GateDefinition;
	candidateArtifact: LoadedResource<ArtifactDefinition>;
	memberArtifacts: Record<string, LoadedResource<ArtifactDefinition>>;
	collaboration: CollaborationState;
	specificationReview: SpecificationReviewReceipt;
}

function optionalObject(value: unknown): RecordValue | undefined {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as RecordValue)
		: undefined;
}

function present(value: unknown): boolean {
	return typeof value === "string" && value.trim() !== "";
}

function validStringArray(value: unknown, nonEmpty = false): value is string[] {
	return (
		Array.isArray(value) &&
		(!nonEmpty || value.length > 0) &&
		value.every((item) => typeof item === "string" && item.trim() !== "")
	);
}

function hasOwn(value: RecordValue, key: string): boolean {
	return Object.hasOwn(value, key);
}

function deepEqual(left: unknown, right: unknown): boolean {
	if (Object.is(left, right)) return true;
	if (Array.isArray(left) || Array.isArray(right)) {
		return (
			Array.isArray(left) &&
			Array.isArray(right) &&
			left.length === right.length &&
			left.every((item, index) => deepEqual(item, right[index]))
		);
	}
	const leftObject = optionalObject(left);
	const rightObject = optionalObject(right);
	if (!leftObject || !rightObject) return false;
	const leftKeys = Object.keys(leftObject).sort();
	const rightKeys = Object.keys(rightObject).sort();
	return (
		leftKeys.length === rightKeys.length &&
		leftKeys.every(
			(key, index) =>
				key === rightKeys[index] &&
				deepEqual(leftObject[key], rightObject[key]),
		)
	);
}

function stringArrayErrors(
	value: unknown,
	label: string,
	nonEmpty = false,
): string[] {
	return validStringArray(value, nonEmpty)
		? []
		: [`${label} must be a${nonEmpty ? " non-empty" : ""} string array`];
}

function idStatementErrors(
	value: unknown,
	label: string,
	nonEmpty = true,
): string[] {
	if (!Array.isArray(value) || (nonEmpty && value.length === 0)) {
		return [`${label} must be a${nonEmpty ? " non-empty" : ""} array`];
	}
	const errors: string[] = [];
	const ids = new Set<string>();
	value.forEach((rawItem, index) => {
		const item = optionalObject(rawItem);
		if (!item || !present(item.id) || !present(item.statement)) {
			errors.push(`${label}[${index}] requires id and statement`);
			return;
		}
		const id = item.id as string;
		if (ids.has(id)) errors.push(`Duplicate ${label} id: ${id}`);
		ids.add(id);
	});
	return errors;
}

function prefixedIdErrors(
	value: unknown,
	prefix: string | undefined,
	label: string,
): string[] {
	if (
		!prefix ||
		!present(value) ||
		!(value as string).startsWith(prefix) ||
		(value as string).length === prefix.length
	) {
		return [`${label} must use the ${prefix ?? "declared"} prefix`];
	}
	return [];
}

function structureErrors(
	candidate: unknown,
	request: RecordValue,
	gate: GateDefinition,
	candidateArtifact: ArtifactDefinition,
	memberArtifacts: Record<string, LoadedResource<ArtifactDefinition>>,
): string[] {
	const errors: string[] = [];
	const root = optionalObject(candidate);
	if (!root) return ["Candidate must be a YAML object"];

	if (root.schemaVersion !== schemas.candidate) {
		errors.push(`schemaVersion must be ${schemas.candidate}`);
	}
	if (root.kind !== gate.candidate.kind) {
		errors.push(`kind must be ${gate.candidate.kind}`);
	}
	if (root.executionId !== request.executionId) {
		errors.push("executionId must match the prepared execution");
	}
	if (root.stage !== request.stage) {
		errors.push("stage must match the prepared stage");
	}
	if (
		root.reviewProfile !== "standard" &&
		root.reviewProfile !== "high-assurance"
	) {
		errors.push("reviewProfile must be standard or high-assurance");
	}
	if (!optionalObject(root.sourceIntentInput)) {
		errors.push("sourceIntentInput must be an object");
	}
	if (hasOwn(root, "artifacts")) {
		errors.push("legacy artifacts envelope is not supported");
	}
	if (request.operation === "feature") {
		const formalization = optionalObject(root.formalization);
		if (!formalization) {
			errors.push("formalization must be an object for a feature Candidate");
		} else {
			if (
				!present(formalization.specificationId) ||
				!/^spec-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(
					formalization.specificationId as string,
				)
			) {
				errors.push(
					"formalization.specificationId must use lowercase spec-<slug> form",
				);
			}
			if (!present(formalization.title)) {
				errors.push("formalization.title is required");
			}
		}
	} else if (root.formalization !== undefined) {
		const formalization = optionalObject(root.formalization);
		if (
			!formalization ||
			!present(formalization.specificationId) ||
			!/^spec-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(
				formalization.specificationId as string,
			) ||
			!present(formalization.title)
		) {
			errors.push(
				"formalization must contain a lowercase specificationId and title when present",
			);
		}
	}
	for (const [memberKey, member] of Object.entries(candidateArtifact.members)) {
		const value = root[memberKey];
		if (member.cardinality === "one") {
			if (!optionalObject(value)) {
				errors.push(`${memberKey} must be an object`);
			}
			continue;
		}
		if (!Array.isArray(value)) {
			errors.push(`${memberKey} must be an array`);
			continue;
		}
		const reasonField = member.absenceReasonField as string;
		if (value.length === 0) {
			if (!present(root[reasonField])) {
				errors.push(`${reasonField} is required when ${memberKey} is empty`);
			}
		} else if (hasOwn(root, reasonField)) {
			errors.push(
				`${reasonField} must be absent when ${memberKey} is not empty`,
			);
		}
	}

	const intent = optionalObject(root.intent);
	if (intent) {
		errors.push(
			...prefixedIdErrors(
				intent.id,
				memberArtifacts.intent?.definition.idPrefix,
				"intent.id",
			),
		);
		for (const field of ["objective", "expectedOutcome", "value"] as const) {
			if (!present(intent[field])) errors.push(`intent.${field} is required`);
		}
		for (const field of [
			"stakeholders",
			"constraints",
			"assumptions",
		] as const) {
			errors.push(...stringArrayErrors(intent[field], `intent.${field}`));
		}
		if (!Array.isArray(intent.openQuestions)) {
			errors.push("intent.openQuestions must be an array");
		} else {
			intent.openQuestions.forEach((rawQuestion, index) => {
				const question = optionalObject(rawQuestion);
				const label = `intent.openQuestions[${index}]`;
				if (
					!question ||
					!present(question.id) ||
					!present(question.question) ||
					!validStringArray(question.affectedRefs, true) ||
					!["open", "resolved"].includes(question.status as string)
				) {
					errors.push(
						`${label} requires id, question, affectedRefs, and open/resolved status`,
					);
				}
			});
		}
		errors.push(
			...idStatementErrors(intent.decisions, "intent.decisions", false),
		);
		const discovery = optionalObject(intent.businessDiscovery);
		if (!discovery) {
			errors.push("intent.businessDiscovery must be an object");
		} else {
			const terms = discovery.terms;
			if (!Array.isArray(terms)) {
				errors.push("intent.businessDiscovery.terms must be an array");
			} else {
				const seenTerms = new Set<string>();
				terms.forEach((rawTerm, index) => {
					const term = optionalObject(rawTerm);
					if (!term || !present(term.term) || !present(term.meaning)) {
						errors.push(
							`intent.businessDiscovery.terms[${index}] requires term and meaning`,
						);
						return;
					}
					const name = term.term as string;
					if (seenTerms.has(name)) {
						errors.push(`Duplicate business term: ${name}`);
					}
					seenTerms.add(name);
				});
			}
			for (const field of [
				"businessRules",
				"businessEvents",
				"boundaryHints",
			] as const) {
				errors.push(
					...stringArrayErrors(
						discovery[field],
						`intent.businessDiscovery.${field}`,
					),
				);
			}
		}
	}

	const features = root.features;
	if (Array.isArray(features)) {
		const ids = new Set<string>();
		features.forEach((rawFeature, index) => {
			const label = `features[${index}]`;
			const feature = optionalObject(rawFeature);
			if (!feature) {
				errors.push(`${label} must be an object`);
				return;
			}
			errors.push(
				...prefixedIdErrors(
					feature.id,
					memberArtifacts.features?.definition.idPrefix,
					`${label}.id`,
				),
			);
			if (present(feature.id)) {
				const id = feature.id as string;
				if (ids.has(id)) errors.push(`Duplicate Feature id: ${id}`);
				ids.add(id);
			}
			for (const field of [
				"intentRef",
				"title",
				"problem",
				"scopeRationale",
			] as const) {
				if (!present(feature[field])) {
					errors.push(`${label}.${field} is required`);
				}
			}
			errors.push(
				...stringArrayErrors(feature.scope, `${label}.scope`),
				...stringArrayErrors(feature.outOfScope, `${label}.outOfScope`),
				...idStatementErrors(feature.requirements, `${label}.requirements`),
				...idStatementErrors(feature.rules, `${label}.rules`),
			);
			if (
				!Array.isArray(feature.acceptanceCriteria) ||
				feature.acceptanceCriteria.length === 0
			) {
				errors.push(`${label}.acceptanceCriteria must be a non-empty array`);
			}
		});
	}

	const contexts = root.contexts;
	if (Array.isArray(contexts)) {
		const ids = new Set<string>();
		contexts.forEach((rawContext, index) => {
			const label = `contexts[${index}]`;
			const context = optionalObject(rawContext);
			if (!context) {
				errors.push(`${label} must be an object`);
				return;
			}
			errors.push(
				...prefixedIdErrors(
					context.id,
					memberArtifacts.contexts?.definition.idPrefix,
					`${label}.id`,
				),
			);
			if (present(context.id)) {
				const id = context.id as string;
				if (ids.has(id)) errors.push(`Duplicate Context id: ${id}`);
				ids.add(id);
			}
			for (const field of [
				"intentRef",
				"title",
				"goal",
				"scopeRationale",
			] as const) {
				if (!present(context[field])) {
					errors.push(`${label}.${field} is required`);
				}
			}
			errors.push(
				...stringArrayErrors(context.appliesTo, `${label}.appliesTo`, true),
				...idStatementErrors(context.rules, `${label}.rules`),
			);
			if (
				!Array.isArray(context.verificationCriteria) ||
				context.verificationCriteria.length === 0
			) {
				errors.push(`${label}.verificationCriteria must be a non-empty array`);
			}
		});
	}
	const grounding = optionalObject(root.grounding);
	if (!grounding) {
		errors.push("grounding must be an object");
	} else {
		if (!Array.isArray(grounding.evidence)) {
			errors.push("grounding.evidence must be an array");
		}
		if (!Array.isArray(grounding.entries)) {
			errors.push("grounding.entries must be an array");
		}
	}
	return errors;
}

function sourceIntentErrors(
	candidate: unknown,
	request: RecordValue,
): string[] {
	return deepEqual(
		optionalObject(candidate)?.sourceIntentInput,
		request.intentInput,
	)
		? []
		: ["sourceIntentInput must exactly match the prepared IntentInput"];
}

function acceptanceCriteriaErrors(candidate: unknown): string[] {
	const root = optionalObject(candidate);
	const intent = root && optionalObject(root.intent);
	const features = root?.features;
	if (!intent || !Array.isArray(features)) return [];

	const errors: string[] = [];
	const criterionIds = new Set<string>();
	features.forEach((rawFeature, featureIndex) => {
		const feature = optionalObject(rawFeature);
		if (!feature) return;
		const label = `features[${featureIndex}]`;
		if (feature.intentRef !== intent.id) {
			errors.push(`${label}.intentRef must match intent.id`);
		}
		const rules = Array.isArray(feature.rules) ? feature.rules : [];
		const requirements = Array.isArray(feature.requirements)
			? feature.requirements
			: [];
		const requirementIds = new Set(
			requirements
				.map((rawRequirement) => optionalObject(rawRequirement)?.id)
				.filter((id): id is string => present(id)),
		);
		const ruleIds = new Set(
			rules
				.map((rawRule) => optionalObject(rawRule)?.id)
				.filter((id): id is string => present(id)),
		);
		const coveredRuleIds = new Set<string>();
		const coveredRequirementIds = new Set<string>();
		const criteria = Array.isArray(feature.acceptanceCriteria)
			? feature.acceptanceCriteria
			: [];
		criteria.forEach((rawCriterion, criterionIndex) => {
			const criterion = optionalObject(rawCriterion);
			const criterionLabel = `${label}.acceptanceCriteria[${criterionIndex}]`;
			if (!criterion) {
				errors.push(`${criterionLabel} must be an object`);
				return;
			}
			if (!present(criterion.id)) {
				errors.push(`${criterionLabel}.id is required`);
			} else {
				const id = criterion.id as string;
				if (criterionIds.has(id)) {
					errors.push(`Duplicate Acceptance Criterion id: ${id}`);
				}
				criterionIds.add(id);
			}
			if (!present(criterion.statement)) {
				errors.push(`${criterionLabel}.statement is required`);
			}
			if (!validStringArray(criterion.verifies, true)) {
				errors.push(
					`${criterionLabel}.verifies must be a non-empty string array`,
				);
			} else {
				for (const ruleRef of criterion.verifies) {
					if (!ruleIds.has(ruleRef)) {
						errors.push(
							`${criterionLabel}.verifies references unknown Rule ${ruleRef}`,
						);
					} else {
						coveredRuleIds.add(ruleRef);
					}
				}
			}
			if (!validStringArray(criterion.verifiesRequirements, true)) {
				errors.push(
					`${criterionLabel}.verifiesRequirements must be a non-empty string array`,
				);
			} else {
				for (const requirementRef of criterion.verifiesRequirements) {
					if (!requirementIds.has(requirementRef)) {
						errors.push(
							`${criterionLabel}.verifiesRequirements references unknown Requirement ${requirementRef}`,
						);
					} else {
						coveredRequirementIds.add(requirementRef);
					}
				}
			}
			if (criterion.scenario !== undefined) {
				const scenario = optionalObject(criterion.scenario);
				if (
					!scenario ||
					!present(scenario.given) ||
					!present(scenario.when) ||
					!present(scenario.then)
				) {
					errors.push(
						`${criterionLabel}.scenario requires given, when, and then`,
					);
				}
			}
		});
		for (const ruleId of ruleIds) {
			if (!coveredRuleIds.has(ruleId)) {
				errors.push(`${label}.rules ${ruleId} has no Acceptance Criterion`);
			}
		}
		for (const requirementId of requirementIds) {
			if (!coveredRequirementIds.has(requirementId)) {
				errors.push(
					`${label}.requirements ${requirementId} has no Acceptance Criterion`,
				);
			}
		}
	});
	return errors;
}

function contextVerificationErrors(candidate: unknown): string[] {
	const root = optionalObject(candidate);
	const intent = root && optionalObject(root.intent);
	const features = root?.features;
	const contexts = root?.contexts;
	if (!intent || !Array.isArray(features) || !Array.isArray(contexts))
		return [];

	const errors: string[] = [];
	const featureIds = new Set(
		features
			.map((rawFeature) => optionalObject(rawFeature)?.id)
			.filter((id): id is string => present(id)),
	);
	const criterionIds = new Set<string>();
	const strengths = new Set(["must", "should", "preference"]);
	const forms = new Set([
		"scenario",
		"measure",
		"review",
		"experience",
		"contract",
	]);

	contexts.forEach((rawContext, contextIndex) => {
		const context = optionalObject(rawContext);
		if (!context) return;
		const label = `contexts[${contextIndex}]`;
		if (context.intentRef !== intent.id) {
			errors.push(`${label}.intentRef must match intent.id`);
		}
		if (validStringArray(context.appliesTo, true)) {
			if (
				context.appliesTo.includes("product") &&
				context.appliesTo.length !== 1
			) {
				errors.push(
					`${label}.appliesTo product cannot be combined with FEA refs`,
				);
			}
			for (const target of context.appliesTo) {
				if (target !== "product" && !featureIds.has(target)) {
					errors.push(
						`${label}.appliesTo references unknown Feature ${target}`,
					);
				}
			}
		}
		const rules = Array.isArray(context.rules) ? context.rules : [];
		const ruleIds = new Set<string>();
		rules.forEach((rawRule, ruleIndex) => {
			const rule = optionalObject(rawRule);
			if (!rule || !present(rule.id)) return;
			const ruleId = rule.id as string;
			ruleIds.add(ruleId);
			if (!strengths.has(rule.strength as string)) {
				errors.push(
					`${label}.rules[${ruleIndex}].strength must be must, should, or preference`,
				);
			}
		});
		const coveredRuleIds = new Set<string>();
		const criteria = Array.isArray(context.verificationCriteria)
			? context.verificationCriteria
			: [];
		criteria.forEach((rawCriterion, criterionIndex) => {
			const criterion = optionalObject(rawCriterion);
			const criterionLabel = `${label}.verificationCriteria[${criterionIndex}]`;
			if (!criterion) {
				errors.push(`${criterionLabel} must be an object`);
				return;
			}
			if (!present(criterion.id)) {
				errors.push(`${criterionLabel}.id is required`);
			} else {
				const id = criterion.id as string;
				if (criterionIds.has(id)) {
					errors.push(`Duplicate Verification Criterion id: ${id}`);
				}
				criterionIds.add(id);
			}
			if (!validStringArray(criterion.verifies, true)) {
				errors.push(
					`${criterionLabel}.verifies must be a non-empty string array`,
				);
			} else {
				for (const ruleRef of criterion.verifies) {
					if (!ruleIds.has(ruleRef)) {
						errors.push(
							`${criterionLabel}.verifies references unknown Rule ${ruleRef}`,
						);
					} else {
						coveredRuleIds.add(ruleRef);
					}
				}
			}
			if (!forms.has(criterion.form as string)) {
				errors.push(
					`${criterionLabel}.form must be scenario, measure, review, experience, or contract`,
				);
			}
			for (const field of [
				"conditions",
				"expectedOutcome",
				"evidence",
			] as const) {
				if (!present(criterion[field])) {
					errors.push(`${criterionLabel}.${field} is required`);
				}
			}
		});
		for (const ruleId of ruleIds) {
			if (!coveredRuleIds.has(ruleId)) {
				errors.push(`${label}.rules ${ruleId} has no Verification Criterion`);
			}
		}
	});
	return errors;
}

interface GroundedTarget {
	id: string;
	sourceRefs: string[];
	confirmationRef?: string;
}

function collectGroundedTargets(
	root: RecordValue,
): Map<string, GroundedTarget> {
	const targets = new Map<string, GroundedTarget>();
	const add = (value: unknown) => {
		const item = optionalObject(value);
		if (!item || !present(item.id)) return;
		targets.set(item.id as string, {
			id: item.id as string,
			sourceRefs: validStringArray(item.sourceRefs) ? [...item.sourceRefs] : [],
			...(present(item.confirmationRef)
				? { confirmationRef: item.confirmationRef as string }
				: {}),
		});
	};
	const intent = optionalObject(root.intent);
	if (intent && Array.isArray(intent.decisions)) {
		for (const decision of intent.decisions) add(decision);
	}
	if (Array.isArray(root.features)) {
		for (const rawFeature of root.features) {
			const feature = optionalObject(rawFeature);
			if (!feature) continue;
			if (Array.isArray(feature.requirements)) {
				for (const requirement of feature.requirements) add(requirement);
			}
			if (Array.isArray(feature.rules)) {
				for (const rule of feature.rules) add(rule);
			}
		}
	}
	if (Array.isArray(root.contexts)) {
		for (const rawContext of root.contexts) {
			const context = optionalObject(rawContext);
			if (!context || !Array.isArray(context.rules)) continue;
			for (const rule of context.rules) add(rule);
		}
	}
	return targets;
}

function groundingConfirmationErrors(
	candidate: unknown,
	collaboration: CollaborationState,
): string[] {
	const root = optionalObject(candidate);
	const grounding = root && optionalObject(root.grounding);
	if (!root || !grounding) return [];
	const evidence = Array.isArray(grounding.evidence) ? grounding.evidence : [];
	const entries = Array.isArray(grounding.entries) ? grounding.entries : [];
	const errors: string[] = [];
	const evidenceIds = new Set<string>();
	for (const [index, rawEvidence] of evidence.entries()) {
		const item = optionalObject(rawEvidence);
		const label = `grounding.evidence[${index}]`;
		if (
			!item ||
			!present(item.id) ||
			!present(item.sourceRef) ||
			!present(item.summary)
		) {
			errors.push(`${label} requires id, sourceRef, and readable summary`);
			continue;
		}
		if (!(item.sourceRef as string).startsWith("intent-input:")) {
			errors.push(`${label}.sourceRef must identify the original IntentInput`);
		}
		if (evidenceIds.has(item.id as string)) {
			errors.push(`Duplicate grounding evidence id: ${item.id as string}`);
		}
		evidenceIds.add(item.id as string);
	}

	const targets = collectGroundedTargets(root);
	const decisions = new Map(
		collaboration.confirmedDecisions.map((decision) => [decision.id, decision]),
	);
	const coveredTargets = new Set<string>();
	for (const [index, rawEntry] of entries.entries()) {
		const entry = optionalObject(rawEntry);
		const label = `grounding.entries[${index}]`;
		if (
			!entry ||
			!present(entry.id) ||
			!validStringArray(entry.affectedRefs, true) ||
			!["explicit", "derived", "unresolved"].includes(entry.origin as string) ||
			!["confirmed", "pending", "rejected"].includes(entry.status as string) ||
			!validStringArray(entry.sourceRefs) ||
			!present(entry.rationale)
		) {
			errors.push(
				`${label} requires id, affectedRefs, origin, status, sourceRefs, and rationale`,
			);
			continue;
		}
		for (const sourceRef of entry.sourceRefs) {
			if (!evidenceIds.has(sourceRef)) {
				errors.push(
					`${label}.sourceRefs references unknown evidence ${sourceRef}`,
				);
			}
		}
		for (const targetRef of entry.affectedRefs) {
			const target = targets.get(targetRef);
			if (!target) {
				errors.push(
					`${label}.affectedRefs must reference a Rule, Requirement, or Decision: ${targetRef}`,
				);
				continue;
			}
			if (coveredTargets.has(targetRef)) {
				errors.push(
					`Grounded target ${targetRef} has multiple grounding entries`,
				);
			}
			coveredTargets.add(targetRef);
			if (
				target.sourceRefs.length !== entry.sourceRefs.length ||
				target.sourceRefs.some(
					(ref) => !(entry.sourceRefs as string[]).includes(ref),
				)
			) {
				errors.push(
					`${targetRef}.sourceRefs must match its grounding entry sourceRefs`,
				);
			}
		}

		if (entry.origin === "explicit") {
			if (entry.status !== "confirmed") {
				errors.push(`${label} explicit grounding must be confirmed`);
			}
			if (present(entry.confirmationRef)) {
				errors.push(
					`${label} explicit Intent content must use sourceRefs, not confirmationRef`,
				);
			}
		} else {
			if (entry.status !== "confirmed") {
				errors.push(
					`${label} ${String(entry.origin)} grounding must be user-confirmed before Gate`,
				);
			}
			if (!present(entry.confirmationRef)) {
				errors.push(
					`${label} ${String(entry.origin)} grounding requires confirmationRef`,
				);
			} else {
				const decision = decisions.get(entry.confirmationRef as string);
				if (!decision) {
					errors.push(
						`${label}.confirmationRef references unknown confirmation ${entry.confirmationRef as string}`,
					);
				} else {
					for (const targetRef of entry.affectedRefs) {
						if (!decision.affectedRefs.includes(targetRef)) {
							errors.push(
								`${label}.confirmationRef is not bound to ${targetRef}`,
							);
						}
						const target = targets.get(targetRef);
						if (target?.confirmationRef !== entry.confirmationRef) {
							errors.push(
								`${targetRef}.confirmationRef must match its grounding audit credential`,
							);
						}
					}
				}
			}
		}
	}
	for (const target of targets.values()) {
		if (!validStringArray(target.sourceRefs)) {
			errors.push(`${target.id}.sourceRefs must be a string array`);
		}
		if (!coveredTargets.has(target.id)) {
			errors.push(`${target.id} has no grounding entry`);
		}
	}
	return errors;
}

function reviewReceiptErrors(
	candidate: unknown,
	candidateContent: string,
	review: SpecificationReviewReceipt,
): string[] {
	const root = optionalObject(candidate);
	if (!root) return [];
	const errors: string[] = [];
	if (
		review.schemaVersion !== schemas.specificationReview ||
		review.candidateDigest !== sha256(candidateContent) ||
		review.status !== "clear" ||
		review.profile !== root.reviewProfile
	) {
		errors.push(
			"Specification Review receipt must be current, complete, and clear",
		);
		return errors;
	}
	const criterionRefs = new Map<string, string[]>();
	if (Array.isArray(root.features)) {
		for (const rawFeature of root.features) {
			const feature = optionalObject(rawFeature);
			if (!feature || !Array.isArray(feature.acceptanceCriteria)) continue;
			for (const rawCriterion of feature.acceptanceCriteria) {
				const criterion = optionalObject(rawCriterion);
				if (!criterion || !present(criterion.id)) continue;
				criterionRefs.set(criterion.id as string, [
					...(validStringArray(criterion.verifies) ? criterion.verifies : []),
					...(validStringArray(criterion.verifiesRequirements)
						? criterion.verifiesRequirements
						: []),
				]);
			}
		}
	}
	if (Array.isArray(root.contexts)) {
		for (const rawContext of root.contexts) {
			const context = optionalObject(rawContext);
			if (!context || !Array.isArray(context.verificationCriteria)) continue;
			for (const rawCriterion of context.verificationCriteria) {
				const criterion = optionalObject(rawCriterion);
				if (!criterion || !present(criterion.id)) continue;
				criterionRefs.set(
					criterion.id as string,
					validStringArray(criterion.verifies) ? criterion.verifies : [],
				);
			}
		}
	}
	const checked = new Set<string>();
	for (const check of review.criterionChecks) {
		const expectedRefs = criterionRefs.get(check.criterionRef);
		if (!expectedRefs) {
			errors.push(
				`Specification Review references unknown criterion ${check.criterionRef}`,
			);
			continue;
		}
		if (checked.has(check.criterionRef)) {
			errors.push(
				`Specification Review repeats criterion ${check.criterionRef}`,
			);
		}
		checked.add(check.criterionRef);
		if (
			check.verdict !== "aligned" ||
			expectedRefs.length !== check.verifiesRefs.length ||
			expectedRefs.some((ref) => !check.verifiesRefs.includes(ref))
		) {
			errors.push(
				`Specification Review check for ${check.criterionRef} is incomplete or not aligned`,
			);
		}
	}
	for (const criterionRef of criterionRefs.keys()) {
		if (!checked.has(criterionRef)) {
			errors.push(`Specification Review did not check ${criterionRef}`);
		}
	}
	if (
		review.semanticIssues.length > 0 ||
		review.groundingIssues.length > 0 ||
		review.questions.length > 0
	) {
		errors.push(
			"Clear Specification Review must not contain unresolved findings",
		);
	}
	return errors;
}

function assertGateArtifactContract(input: GateEvaluationInput): void {
	const memberKeys = Object.keys(
		input.candidateArtifact.definition.members,
	).sort();
	const expectedKeys = ["contexts", "features", "intent"];
	const membersMatch =
		memberKeys.length === expectedKeys.length &&
		memberKeys.every((key, index) => key === expectedKeys[index]);
	const resourcesMatch = Object.entries(
		input.candidateArtifact.definition.members,
	).every(
		([memberKey, member]) =>
			input.memberArtifacts[memberKey]?.ref === member.artifactRef &&
			present(input.memberArtifacts[memberKey]?.definition.idPrefix),
	);
	if (
		input.candidateArtifact.ref !== input.gate.candidate.artifactRef ||
		input.candidateArtifact.definition.kind !== input.gate.candidate.kind ||
		!membersMatch ||
		!resourcesMatch
	) {
		throw new IntentTestError(
			"GATE_ARTIFACT_MISMATCH",
			"Gate evaluation requires the declared Intent/Feature/Context Bundle",
		);
	}
}

export function evaluateGate(input: GateEvaluationInput): GateResult {
	assertGateArtifactContract(input);
	let candidate: unknown;
	let parseError: string | undefined;
	try {
		candidate = parseYaml(input.candidateContent);
	} catch (error) {
		parseError = error instanceof Error ? error.message : String(error);
	}

	const validatorResults = input.gate.validators.map(({ id }) => {
		let errors: string[];
		if (parseError) {
			errors = [`Candidate YAML is invalid: ${parseError}`];
		} else if (id === "candidate-contract") {
			errors = structureErrors(
				candidate,
				input.request,
				input.gate,
				input.candidateArtifact.definition,
				input.memberArtifacts,
			);
		} else if (id === "source-intent-binding") {
			errors = sourceIntentErrors(candidate, input.request);
		} else if (id === "reference-integrity") {
			errors = [
				...acceptanceCriteriaErrors(candidate),
				...contextVerificationErrors(candidate),
			];
		} else if (id === "grounding-confirmation-integrity") {
			errors = groundingConfirmationErrors(candidate, input.collaboration);
		} else if (id === "review-receipt-integrity") {
			errors = reviewReceiptErrors(
				candidate,
				input.candidateContent,
				input.specificationReview,
			);
		} else {
			errors = [`Unsupported validator: ${id}`];
		}
		return {
			id,
			status: errors.length === 0 ? "passed" : "failed",
			errors,
		} satisfies ValidatorResult;
	});
	return {
		schemaVersion: "intent-loom.gate-result/v1alpha1",
		executionId: input.executionId,
		stage: input.stage,
		candidateDigest: sha256(input.candidateContent),
		status: validatorResults.every((result) => result.status === "passed")
			? "passed"
			: "failed",
		validatorResults,
		createdAt: new Date().toISOString(),
	};
}
