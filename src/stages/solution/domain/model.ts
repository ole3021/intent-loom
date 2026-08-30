import type { JsonObject } from "#kernel/api";

export type SolutionSourceType =
	| "app"
	| "app_domain_solution_spec"
	| "requirement_coverage"
	| "domain_realization"
	| "component"
	| "contract"
	| "constraint"
	| "decision";
export type SolutionMutationOperation = "create" | "revise" | "retire";

export interface SolutionSourceSnapshot {
	revision: number;
	status: "active" | "retired";
	artifact_id: string | null;
	retirement_reason: string | null;
	content: JsonObject;
}

export interface SolutionSourceChange {
	operation: SolutionMutationOperation;
	source_type: SolutionSourceType;
	source_id: string;
	change_summary?: string | null;
	previous: SolutionSourceSnapshot | null;
	resulting: SolutionSourceSnapshot;
}

export interface SolutionCandidate {
	schema_version: 1;
	specification_handoff_baseline: {
		artifact_ref: string;
		source_revisions: Array<{ source_ref: string; revision: number }>;
	};
	confirmation: null | {
		recorded_at: string;
		content_digest: string;
		confirmed_by?: string;
	};
	scope: {
		intent_summary: string;
		in_scope: string[];
		out_of_scope: string[];
		affected_solution_specs: Array<{
			spec_ref: string;
			spec_type:
				| "solution_landscape"
				| "app_solution_spec"
				| "app_domain_solution_spec";
			base_revision: number;
			resulting_revision: number;
		}>;
	};
	spec_mutations: Array<{
		spec_ref: string;
		source_changes: SolutionSourceChange[];
	}>;
	implementation_work: Array<{
		id: string;
		objective: string;
		affected_records: string[];
		dependencies: string[];
		completion_boundary: string;
		verification: string[];
	}>;
}

export interface PublishedSolutionArtifact extends SolutionCandidate {
	artifact: {
		id: string;
		kind: "solution_artifact";
		status: "published";
		published_at: string;
	};
	handoff: {
		solution_artifact_ref: string;
		affected_solution_spec_revisions: Array<{
			spec_ref: string;
			revision: number;
		}>;
		trace_slice_ref: string;
	};
}

export interface CurrentSolutionSource {
	specRef: string;
	sourceType: SolutionSourceType;
	sourceId: string;
	snapshot: SolutionSourceSnapshot;
	artifactRefs: string[];
}

export interface SolutionPublicationContext {
	runId: string;
	stageId: string;
	definitionDigest: string;
}

export interface PublishedSolutionResult extends JsonObject {
	artifact: JsonObject;
	artifactPath: string;
	solutionSpecPaths: string[];
	tracePath: string;
	handoff: JsonObject;
	lineage: JsonObject;
}

export interface SolutionRepository {
	loadContext(): Promise<JsonObject>;
	publish(
		candidate: SolutionCandidate,
		context: SolutionPublicationContext,
	): Promise<PublishedSolutionResult>;
	publishDesignDebt(
		debt: JsonObject,
		context: SolutionPublicationContext,
	): Promise<JsonObject>;
}
