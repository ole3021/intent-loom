import { describe, expect, test } from "bun:test";

import {
	createEmptySpecificationBase,
	materializeSpecificationArtifact,
	parseSpecificationArtifactYaml,
} from "../runtime/stages/specification.ts";

function authoredArtifact(): string {
	return `
schemaVersion: intent-loom.specification-artifact/v1
artifactId: SPA-UNIT
createdAt: 2026-07-01T01:00:00Z
intentInputs:
  - { id: INI-UNIT, summary: Add account access, sourceRefs: [SRC-UNIT] }
metadata:
  sources:
    - { id: SRC-UNIT, kind: user-input, locator: intent://unit, description: Unit input }
  decisions: []
  assumptions: []
conceptChanges:
  - conceptId: CON-ACCOUNT
    concept: { name: Account, summary: Account access, sourceRefs: [SRC-UNIT] }
    add:
      - item:
          id: ITEM-SIGN-IN
          kind: requirement
          title: Sign in
          statement: A customer can sign in.
          sourceRefs: [SRC-UNIT]
          decisionRefs: []
          assumptionRefs: []
          relations: []
        impact:
          intentInputRefs: [INI-UNIT]
          sourceRefs: [SRC-UNIT]
          decisionRefs: []
          assumptionRefs: []
          impactedItemRefs: []
    modify: []
    retire: []
`;
}

function revisionArtifact(): string {
	return `
schemaVersion: intent-loom.specification-artifact/v1
artifactId: SPA-UNIT-REVISION
createdAt: 2026-07-01T02:00:00Z
intentInputs:
  - { id: INI-REVISION, summary: Clarify account access, sourceRefs: [SRC-UNIT] }
metadata:
  sources: []
  decisions: []
  assumptions: []
conceptChanges:
  - conceptId: CON-ACCOUNT
    add: []
    modify:
      - itemId: ITEM-SIGN-IN
        patch: { statement: A customer can securely sign in. }
        impact:
          intentInputRefs: [INI-REVISION]
          sourceRefs: [SRC-UNIT]
          decisionRefs: []
          assumptionRefs: []
          impactedItemRefs: [ITEM-SIGN-IN]
    retire: []
`;
}

describe("Specification runtime contract", () => {
	test("parses authored YAML and materializes an incremental Artifact", () => {
		const base = createEmptySpecificationBase();
		const artifact = parseSpecificationArtifactYaml(authoredArtifact());
		const result = materializeSpecificationArtifact(base, artifact);

		expect(result).toMatchObject({
			governance: { lastArtifactId: "SPA-UNIT" },
			concepts: [
				{
					id: "CON-ACCOUNT",
					items: [{ id: "ITEM-SIGN-IN", status: "active" }],
				},
			],
		});
	});

	test("rejects a duplicate Artifact change against the current Base", () => {
		const base = createEmptySpecificationBase();
		const current = materializeSpecificationArtifact(
			base,
			parseSpecificationArtifactYaml(authoredArtifact()),
		);

		expect(() =>
			materializeSpecificationArtifact(
				current,
				parseSpecificationArtifactYaml(authoredArtifact()),
			),
		).toThrow(
			expect.objectContaining({
				code: "SPECIFICATION_DUPLICATE_ID",
			}),
		);
	});

	test("accumulates a later Artifact into the current Base without author-managed versions", () => {
		const initial = materializeSpecificationArtifact(
			createEmptySpecificationBase(),
			parseSpecificationArtifactYaml(authoredArtifact()),
		);
		const result = materializeSpecificationArtifact(
			initial,
			parseSpecificationArtifactYaml(revisionArtifact()),
		);

		expect(result.concepts[0]?.items[0]).toMatchObject({
			id: "ITEM-SIGN-IN",
			statement: "A customer can securely sign in.",
			governance: {
				introducedByArtifact: "SPA-UNIT",
				lastModifiedByArtifact: "SPA-UNIT-REVISION",
			},
		});
	});
});
