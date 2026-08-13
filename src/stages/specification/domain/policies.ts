import { type JsonObject, type JsonValue, sha256 } from "#kernel/api";
import type {
	CurrentSource,
	SourceChange,
	SpecificationCandidate,
} from "./model.ts";
import { specificationCandidateSchema } from "./schema.ts";

export interface SpecificationIssue {
	code: string;
	path: string;
	message: string;
}

export function validateCandidateShape(value: unknown): SpecificationIssue[] {
	const result = specificationCandidateSchema.safeParse(value);
	if (result.success) return [];
	return result.error.issues.map((issue) => ({
		code: "CANDIDATE_SCHEMA_INVALID",
		path: issue.path.join("."),
		message: issue.message,
	}));
}

function withoutNonSemanticFields(value: JsonValue): JsonValue {
	if (Array.isArray(value)) return value.map(withoutNonSemanticFields);
	if (value !== null && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value)
				.filter(([key]) => key !== "change_summary" && key !== "artifact_id")
				.map(([key, item]) => [key, withoutNonSemanticFields(item)]),
		) as JsonObject;
	}
	return value;
}

export function semanticContent(candidate: SpecificationCandidate): JsonObject {
	return withoutNonSemanticFields({
		intent: candidate.intent as unknown as JsonValue,
		clarifications: candidate.clarifications as unknown as JsonValue,
		claims: candidate.claims as unknown as JsonValue,
		domain_mutations: candidate.domain_mutations as unknown as JsonValue,
	}) as JsonObject;
}

export function semanticDigest(candidate: SpecificationCandidate): string {
	return sha256(semanticContent(candidate));
}

function sameSnapshot(left: unknown, right: unknown): boolean {
	return JSON.stringify(left) === JSON.stringify(right);
}

function duplicateValues(values: string[]): string[] {
	const seen = new Set<string>();
	const duplicates = new Set<string>();
	for (const value of values) {
		if (seen.has(value)) duplicates.add(value);
		seen.add(value);
	}
	return [...duplicates];
}

function scopeCode(domain: string): string {
	return domain
		.toUpperCase()
		.replaceAll(/[^A-Z0-9]+/g, "-")
		.replaceAll(/^-|-$/g, "");
}

function sourceCode(sourceType: SourceChange["source_type"]): string {
	return {
		business_object: "OBJ",
		requirement: "REQ",
		acceptance_criterion: "AC",
		cross_domain_relation: "XD",
	}[sourceType];
}

function stringArray(value: unknown): value is string[] {
	return (
		Array.isArray(value) &&
		value.length > 0 &&
		value.every((item) => typeof item === "string" && item.length > 0)
	);
}

function validateSourceContent(
	change: SourceChange,
	path: string,
	issues: SpecificationIssue[],
): void {
	const content = change.resulting.content;
	const requiredStrings: Record<SourceChange["source_type"], string[]> = {
		business_object: ["name", "business_definition"],
		requirement: ["statement", "applicability"],
		acceptance_criterion: ["trigger", "expected_result"],
		cross_domain_relation: [
			"relation_type",
			"business_objective",
			"trigger_condition",
			"local_contribution",
		],
	};
	for (const field of requiredStrings[change.source_type]) {
		if (typeof content[field] !== "string" || content[field].length === 0) {
			issues.push({
				code: "SOURCE_CONTENT_INCOMPLETE",
				path: `${path}.resulting.content.${field}`,
				message: `${change.source_type} requires ${field}.`,
			});
		}
	}
	const requiredArrays: Partial<Record<SourceChange["source_type"], string[]>> =
		{
			business_object: ["lifecycle_states", "state_transition_triggers"],
			requirement: ["acceptance_facts"],
			acceptance_criterion: ["preconditions", "covered_requirements"],
			cross_domain_relation: [
				"related_xd_ids",
				"local_requirements",
				"local_acceptance_criteria",
			],
		};
	for (const field of requiredArrays[change.source_type] ?? []) {
		if (!stringArray(content[field])) {
			issues.push({
				code: "SOURCE_CONTENT_INCOMPLETE",
				path: `${path}.resulting.content.${field}`,
				message: `${change.source_type} requires a non-empty ${field}.`,
			});
		}
	}
	if (
		change.source_type === "cross_domain_relation" &&
		!["dependency", "trigger", "impact"].includes(String(content.relation_type))
	) {
		issues.push({
			code: "XD_RELATION_TYPE_INVALID",
			path: `${path}.resulting.content.relation_type`,
			message: "XD relation_type must be dependency, trigger, or impact.",
		});
	}
}

export function validatePublication(
	candidate: SpecificationCandidate,
	current: Map<string, CurrentSource> = new Map(),
): SpecificationIssue[] {
	const issues = validateCandidateShape(candidate);
	if (issues.length > 0) return issues;
	if (candidate.artifact.status !== "draft") {
		issues.push({
			code: "ARTIFACT_NOT_DRAFT",
			path: "artifact.status",
			message: "Only a draft can be published.",
		});
	}
	if (
		candidate.artifact.id !== null ||
		candidate.artifact.published_at !== null
	) {
		issues.push({
			code: "DRAFT_IDENTITY_ASSIGNED",
			path: "artifact",
			message: "Draft identity is assigned only during publication.",
		});
	}
	if (candidate.workflow?.step !== "publish") {
		issues.push({
			code: "WORKFLOW_NOT_AT_PUBLISH",
			path: "workflow.step",
			message: "Candidate is not at the publish step.",
		});
	}
	for (const [index, clarification] of candidate.clarifications.entries()) {
		if (!clarification.answer?.trim()) {
			issues.push({
				code: "CLARIFICATION_UNANSWERED",
				path: `clarifications.${index}.answer`,
				message: "Every clarification requires a user answer.",
			});
		}
	}
	if (!candidate.confirmation) {
		issues.push({
			code: "CONFIRMATION_MISSING",
			path: "confirmation",
			message: "The complete candidate was not confirmed.",
		});
	} else if (
		candidate.confirmation.content_digest !== semanticDigest(candidate)
	) {
		issues.push({
			code: "CONFIRMATION_STALE",
			path: "confirmation.content_digest",
			message: "Confirmation does not match the candidate.",
		});
	}

	const fragmentIds = new Set(
		candidate.intent.fragments.map((item) => item.id),
	);
	const clarificationIds = new Set(
		candidate.clarifications.map((item) => item.id),
	);
	const claimIds = new Set(candidate.claims.map((item) => item.id));
	for (const duplicate of duplicateValues(
		candidate.intent.fragments.map((item) => item.id),
	)) {
		issues.push({
			code: "DUPLICATE_FRAGMENT_ID",
			path: "intent.fragments",
			message: duplicate,
		});
	}
	for (const duplicate of duplicateValues(
		candidate.clarifications.map((item) => item.id),
	)) {
		issues.push({
			code: "DUPLICATE_CLARIFICATION_ID",
			path: "clarifications",
			message: duplicate,
		});
	}
	for (const duplicate of duplicateValues(
		candidate.claims.map((item) => item.id),
	)) {
		issues.push({
			code: "DUPLICATE_CLAIM_ID",
			path: "claims",
			message: duplicate,
		});
	}
	if (!/^SPEC-ART-RUN-\d{3,}$/.test(candidate.run.id)) {
		issues.push({
			code: "RUN_ID_INVALID",
			path: "run.id",
			message: candidate.run.id,
		});
	}
	for (const [index, fragment] of candidate.intent.fragments.entries()) {
		if (!/^SPEC-ART-FRG-\d{3,}$/.test(fragment.id)) {
			issues.push({
				code: "FRAGMENT_ID_INVALID",
				path: `intent.fragments.${index}.id`,
				message: fragment.id,
			});
		}
		if (!candidate.intent.raw_input.includes(fragment.content)) {
			issues.push({
				code: "FRAGMENT_NOT_VERBATIM",
				path: `intent.fragments.${index}.content`,
				message: fragment.id,
			});
		}
	}
	for (const [index, clarification] of candidate.clarifications.entries()) {
		if (!/^SPEC-ART-CLR-\d{3,}$/.test(clarification.id)) {
			issues.push({
				code: "CLARIFICATION_ID_INVALID",
				path: `clarifications.${index}.id`,
				message: clarification.id,
			});
		}
	}

	const operationsByClaim = new Map<string, Set<string>>();
	const changedSources = new Set<string>();
	const projected = new Map(current);
	for (const [index, claim] of candidate.claims.entries()) {
		if (!/^SPEC-ART-CLM-\d{3,}$/.test(claim.id)) {
			issues.push({
				code: "CLAIM_ID_INVALID",
				path: `claims.${index}.id`,
				message: claim.id,
			});
		}
		if (
			claim.provenance.fragment_ids.length +
				claim.provenance.clarification_ids.length ===
			0
		) {
			issues.push({
				code: "CLAIM_WITHOUT_PROVENANCE",
				path: `claims.${index}`,
				message: claim.id,
			});
		}
		for (const id of claim.provenance.fragment_ids) {
			if (!fragmentIds.has(id))
				issues.push({
					code: "FRAGMENT_NOT_FOUND",
					path: `claims.${index}.provenance`,
					message: id,
				});
		}
		for (const id of claim.provenance.clarification_ids) {
			if (!clarificationIds.has(id))
				issues.push({
					code: "CLARIFICATION_NOT_FOUND",
					path: `claims.${index}.provenance`,
					message: id,
				});
		}
	}

	for (const [domainIndex, mutation] of candidate.domain_mutations.entries()) {
		const expectedPath = `intent/specification/domains/${mutation.domain}.md`;
		if (mutation.domain_spec_path !== expectedPath) {
			issues.push({
				code: "DOMAIN_PATH_INVALID",
				path: `domain_mutations.${domainIndex}.domain_spec_path`,
				message: `Expected ${expectedPath}.`,
			});
		}
		for (const [changeIndex, change] of mutation.source_changes.entries()) {
			const changePath = `domain_mutations.${domainIndex}.source_changes.${changeIndex}`;
			const idPattern = new RegExp(
				`^SPEC-DOM-${sourceCode(change.source_type)}-${scopeCode(mutation.domain)}-\\d{3,}$`,
			);
			if (!idPattern.test(change.source_id)) {
				issues.push({
					code: "SOURCE_ID_INVALID",
					path: `${changePath}.source_id`,
					message: change.source_id,
				});
			}
			if (changedSources.has(change.source_id)) {
				issues.push({
					code: "SOURCE_CHANGED_TWICE",
					path: changePath,
					message: change.source_id,
				});
			}
			changedSources.add(change.source_id);
			for (const claimId of change.claim_ids) {
				if (!claimIds.has(claimId))
					issues.push({
						code: "CLAIM_NOT_FOUND",
						path: `${changePath}.claim_ids`,
						message: claimId,
					});
				const operations = operationsByClaim.get(claimId) ?? new Set<string>();
				operations.add(change.operation);
				operationsByClaim.set(claimId, operations);
			}
			const existing = current.get(change.source_id);
			validateChange(change, existing, changePath, issues);
			validateSourceContent(change, changePath, issues);
			if (
				["business_object", "requirement"].includes(change.source_type) &&
				!change.resulting.provenance
			) {
				issues.push({
					code: "SOURCE_PROVENANCE_MISSING",
					path: `${changePath}.resulting.provenance`,
					message: change.source_id,
				});
			}
			if (
				existing &&
				(existing.domain !== mutation.domain ||
					existing.sourceType !== change.source_type)
			) {
				issues.push({
					code: "SOURCE_IDENTITY_CHANGED",
					path: changePath,
					message: change.source_id,
				});
			}
			projected.set(change.source_id, {
				domain: mutation.domain,
				sourceType: change.source_type,
				sourceId: change.source_id,
				snapshot: change.resulting,
				artifactIds: existing?.artifactIds ?? [],
			});
		}
	}

	for (const [index, claim] of candidate.claims.entries()) {
		const operations = operationsByClaim.get(claim.id) ?? new Set<string>();
		if (claim.disposition === "duplicate") {
			if (operations.size > 0 || claim.related_current_sources.length === 0) {
				issues.push({
					code: "DUPLICATE_DISPOSITION_INVALID",
					path: `claims.${index}`,
					message:
						"Duplicate claims require current Source references and no mutation.",
				});
			}
			for (const sourceId of claim.related_current_sources) {
				if (!current.has(sourceId))
					issues.push({
						code: "RELATED_SOURCE_NOT_FOUND",
						path: `claims.${index}`,
						message: sourceId,
					});
			}
		} else if (!operations.has(claim.disposition)) {
			issues.push({
				code: "CLAIM_MUTATION_MISMATCH",
				path: `claims.${index}.disposition`,
				message: `${claim.id} has no ${claim.disposition} mutation.`,
			});
		}
	}
	validateDerivedReferences(projected, issues);
	return issues;
}

function validateDerivedReferences(
	sources: Map<string, CurrentSource>,
	issues: SpecificationIssue[],
): void {
	const requireActive = (
		id: string,
		type: CurrentSource["sourceType"],
		path: string,
	) => {
		const source = sources.get(id);
		if (
			!source ||
			source.sourceType !== type ||
			source.snapshot.status !== "active"
		) {
			issues.push({ code: "DERIVED_REFERENCE_INVALID", path, message: id });
		}
		return source;
	};
	for (const source of sources.values()) {
		if (source.snapshot.status !== "active") continue;
		const content = source.snapshot.content;
		if (source.sourceType === "acceptance_criterion") {
			for (const id of Array.isArray(content.covered_requirements)
				? content.covered_requirements
				: []) {
				if (typeof id === "string")
					requireActive(
						id,
						"requirement",
						`${source.sourceId}.covered_requirements`,
					);
			}
		}
		if (source.sourceType !== "cross_domain_relation") continue;
		for (const id of Array.isArray(content.local_requirements)
			? content.local_requirements
			: []) {
			if (typeof id !== "string") continue;
			const target = requireActive(
				id,
				"requirement",
				`${source.sourceId}.local_requirements`,
			);
			if (target && target.domain !== source.domain) {
				issues.push({
					code: "XD_LOCAL_REFERENCE_CROSSES_DOMAIN",
					path: source.sourceId,
					message: id,
				});
			}
		}
		for (const id of Array.isArray(content.local_acceptance_criteria)
			? content.local_acceptance_criteria
			: []) {
			if (typeof id === "string")
				requireActive(
					id,
					"acceptance_criterion",
					`${source.sourceId}.local_acceptance_criteria`,
				);
		}
		for (const id of Array.isArray(content.related_xd_ids)
			? content.related_xd_ids
			: []) {
			if (typeof id !== "string") continue;
			const related = requireActive(
				id,
				"cross_domain_relation",
				`${source.sourceId}.related_xd_ids`,
			);
			if (!related) continue;
			const reverse = related.snapshot.content.related_xd_ids;
			if (!Array.isArray(reverse) || !reverse.includes(source.sourceId)) {
				issues.push({
					code: "XD_LINK_NOT_RECIPROCAL",
					path: source.sourceId,
					message: id,
				});
			}
			if (related.snapshot.content.relation_type !== content.relation_type) {
				issues.push({
					code: "XD_RELATION_TYPE_MISMATCH",
					path: source.sourceId,
					message: id,
				});
			}
		}
	}
}

function validateChange(
	change: SourceChange,
	current: CurrentSource | undefined,
	path: string,
	issues: SpecificationIssue[],
): void {
	if (change.operation === "create") {
		if (
			change.previous !== null ||
			current ||
			change.resulting.revision !== 1 ||
			change.resulting.status !== "active"
		) {
			issues.push({
				code: "CREATE_INVALID",
				path,
				message: "Create requires no current Source and active revision 1.",
			});
		}
		return;
	}
	if (current?.snapshot.status === "retired") {
		issues.push({
			code: "RETIRED_SOURCE_IMMUTABLE",
			path,
			message: change.source_id,
		});
		return;
	}
	if (
		!current ||
		!change.previous ||
		!sameSnapshot(change.previous, current.snapshot)
	) {
		issues.push({
			code: "PREVIOUS_SOURCE_STALE",
			path: `${path}.previous`,
			message: change.source_id,
		});
		return;
	}
	if (change.resulting.revision !== change.previous.revision + 1) {
		issues.push({
			code: "REVISION_INVALID",
			path: `${path}.resulting.revision`,
			message: change.source_id,
		});
	}
	if (change.operation === "retire") {
		if (
			change.resulting.status !== "retired" ||
			!change.resulting.retirement_reason
		) {
			issues.push({
				code: "RETIRE_INVALID",
				path,
				message: "Retirement needs retired status and a reason.",
			});
		}
		if (!sameSnapshot(change.previous.content, change.resulting.content)) {
			issues.push({
				code: "RETIRE_CONTENT_CHANGED",
				path,
				message: change.source_id,
			});
		}
	} else if (change.resulting.status !== "active") {
		issues.push({
			code: "REVISE_STATUS_INVALID",
			path,
			message: change.source_id,
		});
	}
}
