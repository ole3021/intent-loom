import { describe, expect, test } from "bun:test";
import {
	CONFLICT_REPORT_SCHEMA_VERSION,
	conflictReportExample,
	conflictReportJsonSchema,
	parseConflictReport,
} from "../contracts/conflict.ts";

describe("Conflict report contract", () => {
	test("publishes and accepts the versioned terminal report shape", () => {
		expect(parseConflictReport(conflictReportExample)).toEqual(
			conflictReportExample,
		);
		expect(conflictReportJsonSchema).toMatchObject({
			properties: {
				schemaVersion: { const: CONFLICT_REPORT_SCHEMA_VERSION },
				reason: { type: "string" },
				affectedReferences: { type: "array", minItems: 1 },
				affectedArtifacts: { type: "array", minItems: 1 },
				questions: { type: "array", minItems: 1 },
				decisionNeeded: { type: "string" },
			},
			required: [
				"schemaVersion",
				"id",
				"reason",
				"affectedReferences",
				"affectedArtifacts",
				"questions",
				"decisionNeeded",
			],
		});
	});

	test("rejects incomplete reports and duplicate question identities", () => {
		expect(() =>
			parseConflictReport({
				...conflictReportExample,
				affectedReferences: [],
			}),
		).toThrow();
		expect(() =>
			parseConflictReport({
				...conflictReportExample,
				questions: [
					...conflictReportExample.questions,
					...conflictReportExample.questions,
				],
			}),
		).toThrow(/duplicate question id/);
	});
});
