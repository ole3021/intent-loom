/** Concrete declarations for authored persistent Specification Base documents. */
import * as z from "zod/v4";

export const SPECIFICATION_BASE_CONTRACT_ID =
	"stage/specification/base" as const;
export const SPECIFICATION_BASE_SCHEMA_VERSION =
	"intent-loom.specification-base/v1" as const;

export const specificationTimestampSchema = z.iso.datetime({ offset: false });
export const specificationBaseIdSchema = z
	.string()
	.regex(/^base\/[a-z][a-z0-9-]*$/);
export const specificationArtifactIdSchema = z
	.string()
	.regex(/^SPA-[A-Za-z0-9._-]+$/);
export const specificationConceptIdSchema = z
	.string()
	.regex(/^CON-[A-Za-z0-9._-]+$/);
export const specificationItemIdSchema = z
	.string()
	.regex(/^ITEM-[A-Za-z0-9._-]+$/);
export const specificationSourceIdSchema = z
	.string()
	.regex(/^SRC-[A-Za-z0-9._-]+$/);
export const specificationDecisionIdSchema = z
	.string()
	.regex(/^DEC-[A-Za-z0-9._-]+$/);
export const specificationAssumptionIdSchema = z
	.string()
	.regex(/^ASM-[A-Za-z0-9._-]+$/);

export const specificationNonEmptyTextSchema = z.string().trim().min(1);
export const specificationSourceRefsSchema = z
	.array(specificationSourceIdSchema)
	.min(1);
export const specificationDecisionRefsSchema = z.array(
	specificationDecisionIdSchema,
);
export const specificationAssumptionRefsSchema = z.array(
	specificationAssumptionIdSchema,
);

export const specificationRecordGovernanceSchema = z
	.object({
		introducedByArtifact: specificationArtifactIdSchema,
		lastModifiedByArtifact: specificationArtifactIdSchema.optional(),
	})
	.strict();

export const specificationSourceKindSchema = z.enum([
	"user-input",
	"document",
	"system",
	"research",
	"confirmation",
]);

export const specificationSourceSchema = z
	.object({
		id: specificationSourceIdSchema,
		kind: specificationSourceKindSchema,
		locator: specificationNonEmptyTextSchema,
		description: specificationNonEmptyTextSchema,
		governance: specificationRecordGovernanceSchema,
	})
	.strict();

export const specificationDecisionStatusSchema = z.enum([
	"proposed",
	"accepted",
	"superseded",
]);

export const specificationDecisionSchema = z
	.object({
		id: specificationDecisionIdSchema,
		statement: specificationNonEmptyTextSchema,
		rationale: specificationNonEmptyTextSchema,
		status: specificationDecisionStatusSchema,
		sourceRefs: specificationSourceRefsSchema,
		governance: specificationRecordGovernanceSchema,
	})
	.strict();

export const specificationAssumptionStatusSchema = z.enum([
	"open",
	"validated",
	"invalidated",
]);

export const specificationAssumptionSchema = z
	.object({
		id: specificationAssumptionIdSchema,
		statement: specificationNonEmptyTextSchema,
		status: specificationAssumptionStatusSchema,
		validationPlan: specificationNonEmptyTextSchema,
		sourceRefs: specificationSourceRefsSchema,
		governance: specificationRecordGovernanceSchema,
	})
	.strict();

export const specificationRelationSchema = z
	.object({
		type: z.enum([
			"depends-on",
			"constrains",
			"verifies",
			"conflicts-with",
			"relates-to",
		]),
		itemRef: specificationItemIdSchema,
	})
	.strict();

export const specificationItemKindSchema = z.enum([
	"outcome",
	"capability",
	"requirement",
	"business-rule",
	"constraint",
	"acceptance-criterion",
]);

export const specificationItemGovernanceSchema = z
	.object({
		introducedByArtifact: specificationArtifactIdSchema,
		lastModifiedByArtifact: specificationArtifactIdSchema,
	})
	.strict();

export const specificationRetirementSchema = z
	.object({
		reason: specificationNonEmptyTextSchema,
		retiredByArtifact: specificationArtifactIdSchema,
	})
	.strict();

export const specificationItemSchema = z
	.object({
		id: specificationItemIdSchema,
		kind: specificationItemKindSchema,
		title: specificationNonEmptyTextSchema,
		statement: specificationNonEmptyTextSchema,
		status: z.enum(["active", "retired"]),
		sourceRefs: specificationSourceRefsSchema,
		decisionRefs: specificationDecisionRefsSchema,
		assumptionRefs: specificationAssumptionRefsSchema,
		relations: z.array(specificationRelationSchema),
		governance: specificationItemGovernanceSchema,
		retirement: specificationRetirementSchema.optional(),
	})
	.strict()
	.superRefine((item, context) => {
		if (item.status === "retired" && !item.retirement) {
			context.addIssue({
				code: "custom",
				message: "retired items require retirement metadata",
				path: ["retirement"],
			});
		}
		if (item.status === "active" && item.retirement) {
			context.addIssue({
				code: "custom",
				message: "active items cannot carry retirement metadata",
				path: ["retirement"],
			});
		}
	});

export const specificationConceptSchema = z
	.object({
		id: specificationConceptIdSchema,
		name: specificationNonEmptyTextSchema,
		summary: specificationNonEmptyTextSchema,
		sourceRefs: specificationSourceRefsSchema,
		governance: specificationRecordGovernanceSchema,
		items: z.array(specificationItemSchema),
	})
	.strict();

export const specificationBaseSchema = z
	.object({
		schemaVersion: z.literal(SPECIFICATION_BASE_SCHEMA_VERSION),
		governance: z
			.object({
				lastArtifactId: specificationArtifactIdSchema.nullable(),
				materializerVersion: z.literal("1"),
			})
			.strict(),
		concepts: z.array(specificationConceptSchema),
		metadata: z
			.object({
				sources: z.array(specificationSourceSchema),
				decisions: z.array(specificationDecisionSchema),
				assumptions: z.array(specificationAssumptionSchema),
			})
			.strict(),
	})
	.strict();

export type SpecificationRecordGovernance = z.infer<
	typeof specificationRecordGovernanceSchema
>;
export type SpecificationSource = z.infer<typeof specificationSourceSchema>;
export type SpecificationDecision = z.infer<typeof specificationDecisionSchema>;
export type SpecificationAssumption = z.infer<
	typeof specificationAssumptionSchema
>;
export type SpecificationRelation = z.infer<typeof specificationRelationSchema>;
export type SpecificationItemKind = z.infer<typeof specificationItemKindSchema>;
export type SpecificationItem = z.infer<typeof specificationItemSchema>;
export type SpecificationConcept = z.infer<typeof specificationConceptSchema>;
export type SpecificationBase = z.infer<typeof specificationBaseSchema>;

/** Optional projection for hosts that require JSON Schema at their boundary. */
export const specificationBaseJsonSchema = z.toJSONSchema(
	specificationBaseSchema,
	{ target: "draft-2020-12" },
) as Record<string, unknown>;
