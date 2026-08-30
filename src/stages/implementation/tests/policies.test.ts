import { expect, test } from "bun:test";
import type { ImplementationCandidate } from "../domain/model.ts";
import {
	implementationSemanticDigest,
	validateImplementationPublication,
} from "../domain/policies.ts";

function candidate(): ImplementationCandidate {
	const value: ImplementationCandidate = {
		schema_version: 1,
		solution_handoff_baseline: {
			solution_artifact_ref: "ART-SOL",
			affected_solution_spec_revisions: [{ spec_ref: "app:web", revision: 1 }],
			trace_slice_ref: "intent/solution/trace.json#ART-SOL",
		},
		code_baseline: {
			reference: "git:base",
			captured_at: "2026-08-16T00:00:00Z",
		},
		validation_basis: {
			acceptance_refs: ["domain:orders#AC-001@1"],
			solution_constraint_refs: ["app:web#CST-001@1"],
			conditions: [
				{
					implementation_work_ref: "UNIT-001",
					expected_outcome: "order accepted",
				},
			],
		},
		confirmation: null,
		scope: {
			objective: "Implement order",
			in_scope: ["order"],
			out_of_scope: [],
		},
		implementation_work: [
			{
				id: "UNIT-001",
				status: "completed",
				objective: "Implement",
				solution_refs: ["app:web#CMP-001@1"],
				changed_locations: [
					{ path: "src/order.ts", change_summary: "add order" },
				],
				dependencies: [],
				completion_boundary: "tests pass",
				verification_refs: ["VER-001"],
			},
		],
		verification: [
			{
				id: "VER-001",
				type: "test",
				scope: "order",
				result: "passed",
				evidence_ref: "evidence:test",
				limitations: [],
			},
		],
		limitations: [],
		excluded_work: [],
		feedback_refs: [],
	};
	value.confirmation = {
		recorded_at: "2026-08-16T00:00:00Z",
		content_digest: implementationSemanticDigest(value),
	};
	return value;
}

test("requires Code Result to derive from the fixed Code Baseline", () => {
	const value = candidate();
	expect(
		validateImplementationPublication(value, {
			reference: "git:result",
			derived_from_baseline_ref: "git:base",
			captured_at: "2026-08-16T01:00:00Z",
		}),
	).toEqual([]);
	expect(
		validateImplementationPublication(value, {
			reference: "git:result",
			derived_from_baseline_ref: "git:other",
			captured_at: "2026-08-16T01:00:00Z",
		}),
	).toContainEqual(expect.objectContaining({ code: "CODE_RESULT_INVALID" }));
});
