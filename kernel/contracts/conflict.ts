import * as z from "zod/v4";

export const CONFLICT_REPORT_SCHEMA_VERSION =
	"intent-loom.conflict-report/v1" as const;

const nonEmptyText = z.string().trim().min(1);

export const conflictQuestionSchema = z
	.object({
		id: nonEmptyText,
		prompt: nonEmptyText,
	})
	.strict();

export const conflictReportSchema = z
	.object({
		schemaVersion: z.literal(CONFLICT_REPORT_SCHEMA_VERSION),
		id: nonEmptyText,
		reason: nonEmptyText,
		affectedReferences: z.array(nonEmptyText).min(1),
		affectedArtifacts: z.array(nonEmptyText).min(1),
		questions: z.array(conflictQuestionSchema).min(1),
		decisionNeeded: nonEmptyText,
	})
	.strict()
	.superRefine((report, context) => {
		const questionIds = new Set<string>();
		for (const [index, question] of report.questions.entries()) {
			if (questionIds.has(question.id)) {
				context.addIssue({
					code: "custom",
					message: `duplicate question id ${question.id}`,
					path: ["questions", index, "id"],
				});
			}
			questionIds.add(question.id);
		}
	});

export type ConflictQuestion = z.infer<typeof conflictQuestionSchema>;
export type ConflictReport = z.infer<typeof conflictReportSchema>;

export const conflictReportJsonSchema = z.toJSONSchema(conflictReportSchema, {
	target: "draft-2020-12",
}) as Record<string, unknown>;

export const conflictReportExample: ConflictReport = {
	schemaVersion: CONFLICT_REPORT_SCHEMA_VERSION,
	id: "specification-base-conflict",
	reason:
		"The current Specification Artifact contradicts an accepted project constraint.",
	affectedReferences: ["base/specification#artifact/run-example/specification"],
	affectedArtifacts: ["specification"],
	questions: [
		{
			id: "accepted-behaviour",
			prompt:
				"Which accepted behaviour should the next explicitly started process preserve?",
		},
	],
	decisionNeeded: "Choose which accepted behaviour remains authoritative.",
};

export function parseConflictReport(value: unknown): ConflictReport {
	return conflictReportSchema.parse(value);
}
