import { type JsonObject, type JsonValue, sha256 } from "#kernel/api";
import type { ValidationCandidate } from "./model.ts";

export interface ValidationIssue {
	code: string;
	path: string;
	message: string;
}

function semantic(value: JsonValue): JsonValue {
	if (Array.isArray(value)) return value.map(semantic);
	if (value !== null && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value)
				.filter(([key]) => key !== "confirmation")
				.map(([key, item]) => [key, semantic(item)]),
		) as JsonObject;
	}
	return value;
}

export function validationSemanticDigest(
	candidate: ValidationCandidate,
): string {
	return sha256(semantic(candidate as unknown as JsonValue));
}

export function validateValidationPublication(
	candidate: ValidationCandidate,
): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	const baseline = candidate.implementation_handoff_baseline;
	if (
		candidate.schema_version !== 1 ||
		!baseline?.implementation_artifact_ref ||
		!baseline.trace_slice_ref ||
		!baseline.code_result_ref
	) {
		issues.push({
			code: "IMPLEMENTATION_HANDOFF_MISSING",
			path: "implementation_handoff_baseline",
			message: "A fixed Implementation Handoff and Code Result are required.",
		});
	}
	if (
		!candidate.validation_environment?.reference ||
		!candidate.validation_environment.facts_digest
	) {
		issues.push({
			code: "VALIDATION_ENVIRONMENT_MISSING",
			path: "validation_environment",
			message:
				"A resolvable environment reference and facts digest are required.",
		});
	}
	if (
		(candidate.validation_basis?.acceptance_refs.length ?? 0) === 0 ||
		(candidate.validation_basis?.conditions.length ?? 0) === 0
	) {
		issues.push({
			code: "VALIDATION_BASIS_INCOMPLETE",
			path: "validation_basis",
			message: "Acceptance refs and observable conditions are required.",
		});
	}
	if (!candidate.confirmation) {
		issues.push({
			code: "CONFIRMATION_MISSING",
			path: "confirmation",
			message: "Candidate is not confirmed.",
		});
	} else if (
		candidate.confirmation.content_digest !==
		validationSemanticDigest(candidate)
	) {
		issues.push({
			code: "CONFIRMATION_STALE",
			path: "confirmation.content_digest",
			message: "Candidate changed after confirmation.",
		});
	}
	if ((candidate.validation_results ?? []).length === 0) {
		issues.push({
			code: "VALIDATION_RESULTS_MISSING",
			path: "validation_results",
			message: "At least one observed result is required.",
		});
	}
	const ids = new Set<string>();
	for (const [index, result] of (
		candidate.validation_results ?? []
	).entries()) {
		if (
			!/^VAL(?:-[A-Z0-9]+(?:-[A-Z0-9]+)*)?-\d{3,}$/.test(result.id) ||
			ids.has(result.id)
		) {
			issues.push({
				code: "VALIDATION_RESULT_ID_INVALID",
				path: `validation_results.${index}.id`,
				message: result.id,
			});
		}
		ids.add(result.id);
		if (result.status !== "passed") {
			issues.push({
				code: "VALIDATION_NOT_PASSED",
				path: `validation_results.${index}.status`,
				message: result.id,
			});
		}
		if (
			result.basis_refs.length === 0 ||
			result.implementation_work_refs.length === 0 ||
			!result.method ||
			!result.observed_outcome ||
			result.evidence_refs.length === 0
		) {
			issues.push({
				code: "VALIDATION_EVIDENCE_INCOMPLETE",
				path: `validation_results.${index}`,
				message: result.id,
			});
		}
		for (const ref of result.basis_refs) {
			if (
				!candidate.validation_basis.acceptance_refs.includes(ref) &&
				!candidate.validation_basis.solution_constraint_refs.includes(ref)
			) {
				issues.push({
					code: "VALIDATION_BASIS_REF_OUT_OF_SCOPE",
					path: `validation_results.${index}.basis_refs`,
					message: ref,
				});
			}
		}
	}
	return issues;
}
