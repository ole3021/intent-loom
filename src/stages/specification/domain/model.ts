import type { JsonObject, JsonValue } from "#kernel/api";

export type SourceType =
	| "business_object"
	| "requirement"
	| "acceptance_criterion"
	| "cross_domain_relation";
export type SourceStatus = "active" | "retired";
export type MutationOperation = "create" | "revise" | "retire";

export interface SourceSnapshot {
	revision: number;
	status: SourceStatus;
	artifact_id: string | null;
	retirement_reason: string | null;
	provenance?: {
		fragment_ids: string[];
		clarification_ids: string[];
	};
	content: JsonObject;
}

export interface SourceChange {
	operation: MutationOperation;
	source_type: SourceType;
	source_id: string;
	claim_ids: string[];
	change_summary?: string | null;
	previous: SourceSnapshot | null;
	resulting: SourceSnapshot;
}

export interface SpecificationCandidate {
	schema_version: 1;
	artifact: {
		id: string | null;
		kind: "specification_artifact";
		status: "draft" | "published";
		published_at: string | null;
	};
	workflow?: {
		step: "analysis" | "review" | "clarify" | "confirm" | "publish";
	};
	run: { id: string };
	intent: {
		raw_input: string;
		fragments: Array<{ id: string; content: string }>;
	};
	clarifications: Array<{
		id: string;
		question: string;
		related_domains: string[];
		blocking_reason: string;
		answer_suggestions: string[];
		answer: string | null;
	}>;
	claims: Array<{
		id: string;
		statement: string;
		provenance: { fragment_ids: string[]; clarification_ids: string[] };
		related_domains: string[];
		related_current_sources: string[];
		disposition: "create" | "duplicate" | "revise" | "retire";
	}>;
	domain_mutations: Array<{
		domain: string;
		domain_spec_path: string;
		source_changes: SourceChange[];
	}>;
	confirmation: null | {
		version: 1;
		recorded_at: string;
		content_digest: string;
		confirmed_by?: string;
	};
}

export interface CurrentSource {
	domain: string;
	sourceType: SourceType;
	sourceId: string;
	snapshot: SourceSnapshot;
	artifactIds: string[];
}

export interface SpecificationTrace extends JsonObject {
	schema_version: 1;
	domains: JsonValue[];
	cross_domain_xd_groups: JsonValue[];
	artifacts: JsonValue[];
}

export interface PublishedSpecificationResult extends JsonObject {
	artifact: JsonObject;
	artifactPath: string;
	domainSpecPaths: string[];
	tracePath: string;
	lineage: JsonObject;
}

export interface PublicationContext {
	runId: string;
	stageId: string;
	definitionDigest: string;
}

export interface SpecificationRepository {
	publish(
		candidate: SpecificationCandidate,
		context: PublicationContext,
	): Promise<PublishedSpecificationResult>;
}
