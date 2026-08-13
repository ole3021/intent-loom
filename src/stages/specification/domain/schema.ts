import { z } from "zod";
import type { SpecificationCandidate } from "./model.ts";

const identifier = z.string().min(1);
const provenance = z
	.object({
		fragment_ids: z.array(identifier),
		clarification_ids: z.array(identifier),
	})
	.strict();

const sourceSnapshot = z
	.object({
		revision: z.number().int().positive(),
		status: z.enum(["active", "retired"]),
		artifact_id: z.string().min(1).nullable(),
		retirement_reason: z.string().min(1).nullable(),
		provenance: provenance.optional(),
		content: z.record(z.string(), z.json()),
	})
	.strict();

const sourceChange = z
	.object({
		operation: z.enum(["create", "revise", "retire"]),
		source_type: z.enum([
			"business_object",
			"requirement",
			"acceptance_criterion",
			"cross_domain_relation",
		]),
		source_id: identifier,
		claim_ids: z.array(identifier).min(1),
		change_summary: z.string().nullable().optional(),
		previous: sourceSnapshot.nullable(),
		resulting: sourceSnapshot,
	})
	.strict();

export const specificationCandidateSchema = z
	.object({
		schema_version: z.literal(1),
		artifact: z
			.object({
				id: z.string().min(1).nullable(),
				kind: z.literal("specification_artifact"),
				status: z.enum(["draft", "published"]),
				published_at: z.string().min(1).nullable(),
			})
			.strict(),
		workflow: z
			.object({
				step: z.enum(["analysis", "review", "clarify", "confirm", "publish"]),
			})
			.strict()
			.optional(),
		run: z.object({ id: identifier }).strict(),
		intent: z
			.object({
				raw_input: z.string().min(1),
				fragments: z
					.array(
						z.object({ id: identifier, content: z.string().min(1) }).strict(),
					)
					.min(1),
			})
			.strict(),
		clarifications: z.array(
			z
				.object({
					id: identifier,
					question: z.string().min(1),
					related_domains: z.array(identifier),
					blocking_reason: z.string().min(1),
					answer_suggestions: z.array(z.string()),
					answer: z.string().min(1).nullable(),
				})
				.strict(),
		),
		claims: z
			.array(
				z
					.object({
						id: identifier,
						statement: z.string().min(1),
						provenance,
						related_domains: z.array(identifier).min(1),
						related_current_sources: z.array(identifier),
						disposition: z.enum(["create", "duplicate", "revise", "retire"]),
					})
					.strict(),
			)
			.min(1),
		domain_mutations: z.array(
			z
				.object({
					domain: identifier,
					domain_spec_path: z.string().min(1),
					source_changes: z.array(sourceChange),
				})
				.strict(),
		),
		confirmation: z
			.object({
				version: z.literal(1),
				recorded_at: z.string().min(1),
				content_digest: z.string().min(1),
				confirmed_by: z.string().min(1).optional(),
			})
			.strict()
			.nullable(),
	})
	.strict();

export function parseSpecificationCandidate(
	value: unknown,
): SpecificationCandidate {
	return specificationCandidateSchema.parse(value) as SpecificationCandidate;
}
