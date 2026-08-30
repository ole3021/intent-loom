import type { JsonObject } from "#kernel/api";

export interface ImplementationCandidate {
	schema_version: 1;
	solution_handoff_baseline: {
		solution_artifact_ref: string;
		affected_solution_spec_revisions: Array<{
			spec_ref: string;
			revision: number;
		}>;
		trace_slice_ref: string;
	};
	code_baseline: { reference: string; captured_at: string };
	validation_basis: {
		acceptance_refs: string[];
		solution_constraint_refs: string[];
		conditions: Array<{
			implementation_work_ref: string;
			expected_outcome: string;
		}>;
	};
	confirmation: null | {
		recorded_at: string;
		content_digest: string;
		confirmed_by?: string;
	};
	scope: { objective: string; in_scope: string[]; out_of_scope: string[] };
	implementation_work: Array<{
		id: string;
		status: "completed" | "excluded" | "blocked";
		objective: string;
		solution_refs: string[];
		changed_locations: Array<{ path: string; change_summary: string }>;
		dependencies: string[];
		completion_boundary: string;
		verification_refs: string[];
	}>;
	verification: Array<{
		id: string;
		type: string;
		scope: string;
		result: "passed" | "failed" | "skipped" | "limited";
		evidence_ref: string;
		limitations: string[];
	}>;
	limitations: string[];
	excluded_work: string[];
	feedback_refs: string[];
}

export interface CodeResult {
	reference: string;
	derived_from_baseline_ref: string;
	captured_at: string;
}

export interface PublishedImplementationArtifact
	extends ImplementationCandidate {
	artifact: {
		id: string;
		kind: "implementation_artifact";
		status: "published";
		published_at: string;
	};
	code_result: CodeResult;
	handoff: {
		implementation_artifact_ref: string;
		trace_slice_ref: string;
	};
}

export interface ImplementationPublicationContext {
	runId: string;
	stageId: string;
	definitionDigest: string;
}

export interface PublishedImplementationResult extends JsonObject {
	artifact: JsonObject;
	artifactPath: string;
	tracePath: string;
	handoff: JsonObject;
	lineage: JsonObject;
}

export interface ImplementationRepository {
	publish(
		candidate: ImplementationCandidate,
		codeResult: CodeResult,
		context: ImplementationPublicationContext,
	): Promise<PublishedImplementationResult>;
	publishFeedback(
		feedback: JsonObject,
		context: ImplementationPublicationContext,
	): Promise<JsonObject>;
}
