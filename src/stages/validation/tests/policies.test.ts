import { expect, test } from "bun:test";
import type { ValidationCandidate } from "../domain/model.ts";
import {
	validateValidationPublication,
	validationSemanticDigest,
} from "../domain/policies.ts";

function candidate(): ValidationCandidate {
	const value: ValidationCandidate = {
		schema_version: 1,
		implementation_handoff_baseline: {
			implementation_artifact_ref: "ART-IMP",
			trace_slice_ref: "intent/implementation/trace.json#ART-IMP",
			code_result_ref: "git:result",
		},
		validation_basis: {
			acceptance_refs: ["domain:orders#AC-001@1"],
			solution_constraint_refs: ["app:web#CST-001@1"],
			conditions: [
				{
					implementation_work_ref: "ART-IMP#UNIT-001",
					expected_outcome: "order accepted",
				},
			],
		},
		validation_environment: {
			reference: "environment:staging",
			facts_digest: "abc123",
		},
		confirmation: null,
		scope: { objective: "Accept order", in_scope: ["order"], out_of_scope: [] },
		validation_results: [
			{
				id: "VAL-001",
				status: "passed",
				basis_refs: ["domain:orders#AC-001@1", "app:web#CST-001@1"],
				implementation_work_refs: ["ART-IMP#UNIT-001"],
				method: "integration",
				observed_outcome: "order accepted",
				evidence_refs: ["evidence:acceptance"],
				limitations: [],
			},
		],
		limitations: [],
		excluded_scope: [],
	};
	value.confirmation = {
		recorded_at: "2026-08-16T00:00:00Z",
		content_digest: validationSemanticDigest(value),
	};
	return value;
}

test("publishes only confirmed passed results with in-scope evidence", () => {
	const value = candidate();
	expect(validateValidationPublication(value)).toEqual([]);
	const result = value.validation_results[0];
	if (!result) throw new Error("Fixture has no Validation Result.");
	result.status = "failed";
	expect(validateValidationPublication(value)).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ code: "CONFIRMATION_STALE" }),
			expect.objectContaining({ code: "VALIDATION_NOT_PASSED" }),
		]),
	);
});
