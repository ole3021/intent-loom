import { type JsonObject, type JsonValue, sha256 } from "#kernel/api";
import type { CodeResult, ImplementationCandidate } from "./model.ts";

export interface ImplementationIssue {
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

export function implementationSemanticDigest(
	candidate: ImplementationCandidate,
): string {
	return sha256(semantic(candidate as unknown as JsonValue));
}

export function validateImplementationPublication(
	candidate: ImplementationCandidate,
	codeResult?: CodeResult,
): ImplementationIssue[] {
	const issues: ImplementationIssue[] = [];
	if (candidate.schema_version !== 1)
		issues.push({
			code: "SCHEMA_VERSION_INVALID",
			path: "schema_version",
			message: "1",
		});
	if (
		!candidate.solution_handoff_baseline?.solution_artifact_ref ||
		!candidate.solution_handoff_baseline.trace_slice_ref
	) {
		issues.push({
			code: "SOLUTION_HANDOFF_MISSING",
			path: "solution_handoff_baseline",
			message: "A complete Solution Handoff is required.",
		});
	}
	if (!candidate.code_baseline?.reference)
		issues.push({
			code: "CODE_BASELINE_MISSING",
			path: "code_baseline",
			message: "reference",
		});
	if (!candidate.confirmation) {
		issues.push({
			code: "CONFIRMATION_MISSING",
			path: "confirmation",
			message: "Candidate is not confirmed.",
		});
	} else if (
		candidate.confirmation.content_digest !==
		implementationSemanticDigest(candidate)
	) {
		issues.push({
			code: "CONFIRMATION_STALE",
			path: "confirmation.content_digest",
			message: "Candidate changed after confirmation.",
		});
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
			unit.solution_refs.length === 0
		) {
			issues.push({
				code: "IMPLEMENTATION_UNIT_INCOMPLETE",
				path: `implementation_work.${index}`,
				message: unit.id,
			});
		}
		if (
			unit.status === "completed" &&
			(unit.changed_locations.length === 0 ||
				unit.verification_refs.length === 0)
		) {
			issues.push({
				code: "COMPLETED_UNIT_UNVERIFIED",
				path: `implementation_work.${index}`,
				message: unit.id,
			});
		}
		for (const location of unit.changed_locations) {
			if (
				!location.path ||
				location.path.startsWith("/") ||
				location.path.split(/[\\/]/).includes("..")
			) {
				issues.push({
					code: "CODE_LOCATION_INVALID",
					path: `implementation_work.${index}.changed_locations`,
					message: location.path,
				});
			}
		}
	}
	const verificationIds = new Set<string>();
	for (const [index, verification] of (
		candidate.verification ?? []
	).entries()) {
		if (
			!/^VER(?:-[A-Z0-9]+(?:-[A-Z0-9]+)*)?-\d{3,}$/.test(verification.id) ||
			verificationIds.has(verification.id)
		) {
			issues.push({
				code: "VERIFICATION_ID_INVALID",
				path: `verification.${index}.id`,
				message: verification.id,
			});
		}
		verificationIds.add(verification.id);
		if (verification.result === "failed")
			issues.push({
				code: "VERIFICATION_FAILED",
				path: `verification.${index}`,
				message: verification.id,
			});
		if (
			["skipped", "limited"].includes(verification.result) &&
			verification.limitations.length === 0
		) {
			issues.push({
				code: "VERIFICATION_LIMIT_UNEXPLAINED",
				path: `verification.${index}`,
				message: verification.id,
			});
		}
		if (!verification.evidence_ref)
			issues.push({
				code: "VERIFICATION_EVIDENCE_MISSING",
				path: `verification.${index}.evidence_ref`,
				message: verification.id,
			});
	}
	for (const [index, unit] of (candidate.implementation_work ?? []).entries()) {
		for (const ref of unit.verification_refs) {
			if (!verificationIds.has(ref))
				issues.push({
					code: "VERIFICATION_REF_NOT_FOUND",
					path: `implementation_work.${index}.verification_refs`,
					message: ref,
				});
		}
	}
	if (
		candidate.validation_basis?.acceptance_refs.length === 0 ||
		candidate.validation_basis?.conditions.length === 0
	) {
		issues.push({
			code: "VALIDATION_BASIS_INCOMPLETE",
			path: "validation_basis",
			message: "Acceptance refs and observable conditions are required.",
		});
	}
	if (codeResult) {
		if (
			!codeResult.reference ||
			codeResult.derived_from_baseline_ref !== candidate.code_baseline.reference
		) {
			issues.push({
				code: "CODE_RESULT_INVALID",
				path: "code_result",
				message: "Code Result must derive from the fixed Code Baseline.",
			});
		}
	}
	return issues;
}
