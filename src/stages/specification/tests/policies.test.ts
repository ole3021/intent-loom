import { expect, test } from "bun:test";
import type { SpecificationCandidate } from "../domain/model.ts";
import { semanticDigest, validatePublication } from "../domain/policies.ts";

function emptyCandidate(): SpecificationCandidate {
	return {
		schema_version: 1,
		artifact: {
			id: null,
			kind: "specification_artifact",
			status: "draft",
			published_at: null,
		},
		workflow: { step: "publish" },
		run: { id: "SPEC-ART-RUN-001" },
		intent: {
			raw_input: "Keep the draft local.",
			fragments: [{ id: "SPEC-ART-FRG-001", content: "Keep the draft local." }],
		},
		clarifications: [],
		claims: [
			{
				id: "SPEC-ART-CLM-001",
				statement: "Keep the draft local.",
				provenance: {
					fragment_ids: ["SPEC-ART-FRG-001"],
					clarification_ids: [],
				},
				related_domains: ["draft"],
				related_current_sources: [],
				disposition: "create",
			},
		],
		domain_mutations: [
			{
				domain: "draft",
				domain_spec_path: "intent/specification/domains/draft.md",
				source_changes: [
					{
						operation: "create",
						source_type: "requirement",
						source_id: "SPEC-DOM-REQ-DRAFT-001",
						claim_ids: ["SPEC-ART-CLM-001"],
						previous: null,
						resulting: {
							revision: 1,
							status: "active",
							artifact_id: null,
							retirement_reason: null,
							provenance: {
								fragment_ids: ["SPEC-ART-FRG-001"],
								clarification_ids: [],
							},
							content: {
								statement: "Keep the draft local.",
								applicability: "Before publication",
								acceptance_facts: ["The draft is local."],
								failure_boundary: null,
							},
						},
					},
				],
			},
		],
		confirmation: null,
	};
}

test("confirmation digest ignores publication-assigned artifact IDs and change summaries", () => {
	const candidate = emptyCandidate();
	const first = semanticDigest(candidate);
	candidate.artifact.id = "SPEC-ART-20260813-001";
	expect(semanticDigest(candidate)).toBe(first);
});

test("publication rejects a stale confirmation", () => {
	const candidate = emptyCandidate();
	candidate.confirmation = {
		version: 1,
		recorded_at: new Date().toISOString(),
		content_digest: "stale",
	};
	expect(validatePublication(candidate).map((issue) => issue.code)).toContain(
		"CONFIRMATION_STALE",
	);
});
