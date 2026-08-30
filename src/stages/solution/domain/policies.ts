import { type JsonObject, type JsonValue, sha256 } from "#kernel/api";
import type {
	CurrentSolutionSource,
	SolutionCandidate,
	SolutionSourceChange,
	SolutionSourceType,
} from "./model.ts";

export interface SolutionIssue {
	code: string;
	path: string;
	message: string;
}

function withoutNonSemantic(value: JsonValue): JsonValue {
	if (Array.isArray(value)) return value.map(withoutNonSemantic);
	if (value !== null && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value)
				.filter(([key]) => key !== "change_summary" && key !== "artifact_id")
				.map(([key, item]) => [key, withoutNonSemantic(item)]),
		) as JsonObject;
	}
	return value;
}

export function solutionSemanticDigest(candidate: SolutionCandidate): string {
	return sha256(
		withoutNonSemantic({
			specification_handoff_baseline:
				candidate.specification_handoff_baseline as unknown as JsonValue,
			scope: candidate.scope as unknown as JsonValue,
			spec_mutations: candidate.spec_mutations as unknown as JsonValue,
			implementation_work:
				candidate.implementation_work as unknown as JsonValue,
		}),
	);
}

export function solutionSourceRef(specRef: string, sourceId: string): string {
	return `${specRef}#${sourceId}`;
}

export function solutionSpecPath(specRef: string): string | undefined {
	if (specRef === "landscape") return "intent/solution/landscape.md";
	const app = /^app:([a-z0-9][a-z0-9-]*)$/.exec(specRef);
	if (app?.[1]) {
		return `intent/solution/apps/${app[1]}/app-solution-spec.md`;
	}
	const domain = /^app-domain:([a-z0-9][a-z0-9-]*):([a-z0-9][a-z0-9-]*)$/.exec(
		specRef,
	);
	if (domain?.[1] && domain[2]) {
		return `intent/solution/apps/${domain[1]}/domains/${domain[2]}.md`;
	}
	return undefined;
}

function sourceCode(type: SolutionSourceType): string {
	return {
		app: "APP",
		app_domain_solution_spec: "DOM",
		requirement_coverage: "COV",
		domain_realization: "REAL",
		component: "CMP",
		contract: "CTR",
		constraint: "CST",
		decision: "DEC",
	}[type];
}

function same(left: unknown, right: unknown): boolean {
	return JSON.stringify(left) === JSON.stringify(right);
}

function validateChange(
	change: SolutionSourceChange,
	current: CurrentSolutionSource | undefined,
	path: string,
	issues: SolutionIssue[],
): void {
	if (Object.keys(change.resulting.content).length === 0) {
		issues.push({
			code: "SOURCE_CONTENT_EMPTY",
			path,
			message: change.source_id,
		});
	}
	if (change.operation === "create") {
		if (
			change.previous !== null ||
			current ||
			change.resulting.revision !== 1 ||
			change.resulting.status !== "active"
		) {
			issues.push({ code: "CREATE_INVALID", path, message: change.source_id });
		}
		return;
	}
	if (
		!current ||
		current.snapshot.status === "retired" ||
		!change.previous ||
		!same(current.snapshot, change.previous)
	) {
		issues.push({
			code: "PREVIOUS_SOURCE_STALE",
			path,
			message: change.source_id,
		});
		return;
	}
	if (change.resulting.revision !== change.previous.revision + 1) {
		issues.push({ code: "REVISION_INVALID", path, message: change.source_id });
	}
	if (change.operation === "retire") {
		if (
			change.resulting.status !== "retired" ||
			!change.resulting.retirement_reason ||
			!same(change.previous.content, change.resulting.content)
		) {
			issues.push({ code: "RETIRE_INVALID", path, message: change.source_id });
		}
	} else if (change.resulting.status !== "active") {
		issues.push({
			code: "REVISE_STATUS_INVALID",
			path,
			message: change.source_id,
		});
	}
}

export function validateSolutionPublication(
	candidate: SolutionCandidate,
	current: Map<string, CurrentSolutionSource> = new Map(),
): SolutionIssue[] {
	const issues: SolutionIssue[] = [];
	if (candidate.schema_version !== 1) {
		issues.push({
			code: "SCHEMA_VERSION_INVALID",
			path: "schema_version",
			message: "1",
		});
	}
	if (!candidate.specification_handoff_baseline?.artifact_ref) {
		issues.push({
			code: "HANDOFF_BASELINE_MISSING",
			path: "specification_handoff_baseline",
			message: "artifact_ref",
		});
	}
	if (
		(candidate.specification_handoff_baseline?.source_revisions.length ?? 0) ===
			0 ||
		candidate.specification_handoff_baseline.source_revisions.some(
			(item) =>
				!item.source_ref ||
				!Number.isInteger(item.revision) ||
				item.revision < 1,
		)
	) {
		issues.push({
			code: "HANDOFF_SOURCE_REVISIONS_INVALID",
			path: "specification_handoff_baseline.source_revisions",
			message: "At least one exact published Source revision is required.",
		});
	}
	if (!candidate.confirmation) {
		issues.push({
			code: "CONFIRMATION_MISSING",
			path: "confirmation",
			message: "Candidate is not confirmed.",
		});
	} else if (
		candidate.confirmation.content_digest !== solutionSemanticDigest(candidate)
	) {
		issues.push({
			code: "CONFIRMATION_STALE",
			path: "confirmation.content_digest",
			message: "Candidate changed after confirmation.",
		});
	}
	const affected = new Map<
		string,
		SolutionCandidate["scope"]["affected_solution_specs"][number]
	>();
	for (const [index, item] of (
		candidate.scope?.affected_solution_specs ?? []
	).entries()) {
		if (affected.has(item.spec_ref))
			issues.push({
				code: "AFFECTED_SPEC_DUPLICATE",
				path: `scope.affected_solution_specs.${index}`,
				message: item.spec_ref,
			});
		affected.set(item.spec_ref, item);
	}
	const changed = new Set<string>();
	const mutatedSpecs = new Set<string>();
	const projected = new Map(current);
	for (const [mutationIndex, mutation] of (
		candidate.spec_mutations ?? []
	).entries()) {
		const path = `spec_mutations.${mutationIndex}`;
		if (mutatedSpecs.has(mutation.spec_ref))
			issues.push({
				code: "SPEC_MUTATED_TWICE",
				path,
				message: mutation.spec_ref,
			});
		mutatedSpecs.add(mutation.spec_ref);
		if (!solutionSpecPath(mutation.spec_ref)) {
			issues.push({
				code: "SPEC_REF_INVALID",
				path: `${path}.spec_ref`,
				message: mutation.spec_ref,
			});
		}
		if (!affected.has(mutation.spec_ref)) {
			issues.push({
				code: "AFFECTED_SPEC_MISSING",
				path,
				message: mutation.spec_ref,
			});
		}
		for (const [changeIndex, change] of mutation.source_changes.entries()) {
			const changePath = `${path}.source_changes.${changeIndex}`;
			if (
				!new RegExp(
					`^${sourceCode(change.source_type)}(?:-[A-Z0-9]+(?:-[A-Z0-9]+)*)?-\\d{3,}$`,
				).test(change.source_id)
			) {
				issues.push({
					code: "SOURCE_ID_INVALID",
					path: `${changePath}.source_id`,
					message: change.source_id,
				});
			}
			const ref = solutionSourceRef(mutation.spec_ref, change.source_id);
			if (changed.has(ref))
				issues.push({
					code: "SOURCE_CHANGED_TWICE",
					path: changePath,
					message: ref,
				});
			changed.add(ref);
			const existing = current.get(ref);
			validateChange(change, existing, changePath, issues);
			if (existing && existing.sourceType !== change.source_type) {
				issues.push({
					code: "SOURCE_TYPE_CHANGED",
					path: changePath,
					message: ref,
				});
			}
			projected.set(ref, {
				specRef: mutation.spec_ref,
				sourceType: change.source_type,
				sourceId: change.source_id,
				snapshot: change.resulting,
				artifactRefs: existing?.artifactRefs ?? [],
			});
		}
	}
	for (const scope of affected.values()) {
		if (scope.resulting_revision !== scope.base_revision + 1) {
			issues.push({
				code: "SPEC_REVISION_INVALID",
				path: "scope.affected_solution_specs",
				message: scope.spec_ref,
			});
		}
	}
	const unitIds = new Set<string>();
	for (const [index, unit] of (candidate.implementation_work ?? []).entries()) {
		if (
			!/^UNIT(?:-[A-Z0-9]+(?:-[A-Z0-9]+)*)?-\d{3,}$/.test(unit.id) ||
			unitIds.has(unit.id)
		) {
			issues.push({
				code: "IMPLEMENTATION_UNIT_ID_INVALID",
				path: `implementation_work.${index}.id`,
				message: unit.id,
			});
		}
		unitIds.add(unit.id);
		if (
			!unit.objective ||
			!unit.completion_boundary ||
			unit.affected_records.length === 0 ||
			unit.verification.length === 0
		) {
			issues.push({
				code: "IMPLEMENTATION_UNIT_INCOMPLETE",
				path: `implementation_work.${index}`,
				message: unit.id,
			});
		}
		for (const ref of unit.affected_records) {
			const stableRef = ref.replace(/@\d+$/, "");
			if (!projected.has(stableRef)) {
				issues.push({
					code: "AFFECTED_RECORD_NOT_FOUND",
					path: `implementation_work.${index}`,
					message: ref,
				});
			}
		}
	}
	for (const source of projected.values()) {
		if (
			source.sourceType !== "app_domain_solution_spec" ||
			source.snapshot.status !== "active"
		)
			continue;
		const domainRef = source.snapshot.content.specification_domain_ref;
		const role = source.snapshot.content.role;
		if (
			typeof domainRef !== "string" ||
			!["owner", "client", "projection", "interaction"].includes(String(role))
		) {
			issues.push({
				code: "APP_DOMAIN_ROLE_INVALID",
				path: solutionSourceRef(source.specRef, source.sourceId),
				message: String(domainRef),
			});
		}
	}
	const owners = new Map<string, number>();
	const activeDomains = new Set<string>();
	for (const source of projected.values()) {
		if (
			source.sourceType !== "app_domain_solution_spec" ||
			source.snapshot.status !== "active"
		)
			continue;
		const domain = String(source.snapshot.content.specification_domain_ref);
		activeDomains.add(domain);
		if (source.snapshot.content.role === "owner")
			owners.set(domain, (owners.get(domain) ?? 0) + 1);
	}
	for (const domain of activeDomains) {
		const count = owners.get(domain) ?? 0;
		if (count !== 1)
			issues.push({
				code: "DOMAIN_OWNER_NOT_UNIQUE",
				path: domain,
				message: String(count),
			});
	}
	return issues;
}
