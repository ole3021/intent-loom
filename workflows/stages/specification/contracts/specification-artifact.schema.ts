/** Concrete declarations for authored incremental Specification Artifacts. */
import * as z from "zod/v4";

import {
	specificationArtifactIdSchema,
	specificationAssumptionIdSchema,
	specificationAssumptionStatusSchema,
	specificationConceptIdSchema,
	specificationDecisionIdSchema,
	specificationDecisionStatusSchema,
	specificationItemIdSchema,
	specificationItemKindSchema,
	specificationNonEmptyTextSchema,
	specificationRelationSchema,
	specificationSourceIdSchema,
	specificationSourceKindSchema,
	specificationTimestampSchema,
} from "./specification-base.schema.ts";

export const SPECIFICATION_ARTIFACT_CONTRACT_ID =
	"stage/specification/artifact" as const;
export const SPECIFICATION_ARTIFACT_SCHEMA_VERSION =
	"intent-loom.specification-artifact/v1" as const;

const intentInputId = z.string().regex(/^INI-[A-Za-z0-9._-]+$/);
const sourceRefs = z.array(specificationSourceIdSchema).min(1);
const decisionRefs = z.array(specificationDecisionIdSchema);
const assumptionRefs = z.array(specificationAssumptionIdSchema);

export const specificationImpactSchema = z
	.object({
		intentInputRefs: z.array(intentInputId).min(1),
		sourceRefs,
		decisionRefs,
		assumptionRefs,
		impactedItemRefs: z.array(specificationItemIdSchema),
	})
	.strict();

export const specificationArtifactItemSchema = z
	.object({
		id: specificationItemIdSchema,
		kind: specificationItemKindSchema,
		title: specificationNonEmptyTextSchema,
		statement: specificationNonEmptyTextSchema,
		sourceRefs,
		decisionRefs,
		assumptionRefs,
		relations: z.array(specificationRelationSchema),
	})
	.strict();

export const specificationItemPatchSchema = z
	.object({
		kind: specificationItemKindSchema.optional(),
		title: specificationNonEmptyTextSchema.optional(),
		statement: specificationNonEmptyTextSchema.optional(),
		sourceRefs: sourceRefs.optional(),
		decisionRefs: decisionRefs.optional(),
		assumptionRefs: assumptionRefs.optional(),
		relations: z.array(specificationRelationSchema).optional(),
	})
	.strict()
	.refine((patch) => Object.keys(patch).length > 0, {
		message: "a modification patch must change at least one field",
	});

const specificationDecisionPatchSchema = z
	.object({
		statement: specificationNonEmptyTextSchema.optional(),
		rationale: specificationNonEmptyTextSchema.optional(),
		status: specificationDecisionStatusSchema.optional(),
		sourceRefs: sourceRefs.optional(),
	})
	.strict()
	.refine((patch) => Object.keys(patch).length > 0, {
		message: "a Decision patch must change at least one field",
	});

const specificationAssumptionPatchSchema = z
	.object({
		statement: specificationNonEmptyTextSchema.optional(),
		status: specificationAssumptionStatusSchema.optional(),
		validationPlan: specificationNonEmptyTextSchema.optional(),
		sourceRefs: sourceRefs.optional(),
	})
	.strict()
	.refine((patch) => Object.keys(patch).length > 0, {
		message: "an Assumption patch must change at least one field",
	});

export const specificationConceptChangeSchema = z
	.object({
		conceptId: specificationConceptIdSchema,
		concept: z
			.object({
				name: specificationNonEmptyTextSchema,
				summary: specificationNonEmptyTextSchema,
				sourceRefs,
			})
			.strict()
			.optional(),
		conceptPatch: z
			.object({
				name: specificationNonEmptyTextSchema.optional(),
				summary: specificationNonEmptyTextSchema.optional(),
				sourceRefs: sourceRefs.optional(),
			})
			.strict()
			.refine((patch) => Object.keys(patch).length > 0, {
				message: "a Concept patch must change at least one field",
			})
			.optional(),
		add: z.array(
			z
				.object({
					item: specificationArtifactItemSchema,
					impact: specificationImpactSchema,
				})
				.strict(),
		),
		modify: z.array(
			z
				.object({
					itemId: specificationItemIdSchema,
					patch: specificationItemPatchSchema,
					impact: specificationImpactSchema,
				})
				.strict(),
		),
		retire: z.array(
			z
				.object({
					itemId: specificationItemIdSchema,
					reason: specificationNonEmptyTextSchema,
					impact: specificationImpactSchema,
				})
				.strict(),
		),
	})
	.strict()
	.refine(
		(change) =>
			change.add.length + change.modify.length + change.retire.length > 0,
		{ message: "a Concept change set must contain an add, modify, or retire" },
	);

export const specificationArtifactSchema = z
	.object({
		schemaVersion: z.literal(SPECIFICATION_ARTIFACT_SCHEMA_VERSION),
		artifactId: specificationArtifactIdSchema,
		createdAt: specificationTimestampSchema,
		intentInputs: z
			.array(
				z
					.object({
						id: intentInputId,
						summary: specificationNonEmptyTextSchema,
						sourceRefs,
					})
					.strict(),
			)
			.min(1),
		metadata: z
			.object({
				sources: z.array(
					z
						.object({
							id: specificationSourceIdSchema,
							kind: specificationSourceKindSchema,
							locator: specificationNonEmptyTextSchema,
							description: specificationNonEmptyTextSchema,
						})
						.strict(),
				),
				decisions: z.array(
					z
						.object({
							id: specificationDecisionIdSchema,
							statement: specificationNonEmptyTextSchema,
							rationale: specificationNonEmptyTextSchema,
							status: specificationDecisionStatusSchema,
							sourceRefs,
						})
						.strict(),
				),
			assumptions: z.array(
					z
						.object({
							id: specificationAssumptionIdSchema,
							statement: specificationNonEmptyTextSchema,
							status: specificationAssumptionStatusSchema,
							validationPlan: specificationNonEmptyTextSchema,
							sourceRefs,
						})
					.strict(),
				),
			decisionChanges: z.array(
				z.object({ id: specificationDecisionIdSchema, patch: specificationDecisionPatchSchema, impact: specificationImpactSchema }).strict(),
			).default([]),
			assumptionChanges: z.array(
				z.object({ id: specificationAssumptionIdSchema, patch: specificationAssumptionPatchSchema, impact: specificationImpactSchema }).strict(),
			).default([]),
			})
			.strict(),
		conceptChanges: z.array(specificationConceptChangeSchema).min(1),
	})
	.strict();

export type SpecificationImpact = z.infer<typeof specificationImpactSchema>;
export type SpecificationArtifact = z.infer<typeof specificationArtifactSchema>;

/** Optional projection for hosts that require JSON Schema at their boundary. */
export const specificationArtifactJsonSchema = z.toJSONSchema(
	specificationArtifactSchema,
	{ target: "draft-2020-12" },
) as Record<string, unknown>;
