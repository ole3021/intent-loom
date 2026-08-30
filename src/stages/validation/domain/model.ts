import type { JsonObject } from "#kernel/api";

export interface ValidationCandidate {
	schema_version: 1;
	implementation_handoff_baseline: {
		implementation_artifact_ref: string;
		trace_slice_ref: string;
		code_result_ref: string;
	};
	validation_basis: {
		acceptance_refs: string[];
		solution_constraint_refs: string[];
		conditions: Array<{
			implementation_work_ref: string;
			expected_outcome: string;
		}>;
	};
	validation_environment: { reference: string; facts_digest: string };
	confirmation: null | {
		recorded_at: string;
		content_digest: string;
		confirmed_by?: string;
	};
	scope: { objective: string; in_scope: string[]; out_of_scope: string[] };
	validation_results: Array<{
		id: string;
		status: "passed" | "failed" | "blocked" | "limited";
		basis_refs: string[];
		implementation_work_refs: string[];
		method: string;
		observed_outcome: string;
		evidence_refs: string[];
		limitations: string[];
	}>;
	limitations: string[];
	excluded_scope: string[];
}

export interface PublishedValidationArtifact extends ValidationCandidate {
	artifact: {
		id: string;
		kind: "validation_artifact";
		status: "published";
		published_at: string;
	};
	handoff: { validation_artifact_ref: string; trace_slice_ref: string };
}

export interface ValidationPublicationContext {
	runId: string;
	stageId: string;
	definitionDigest: string;
}

export interface PublishedValidationResult extends JsonObject {
	artifact: JsonObject;
	artifactPath: string;
	tracePath: string;
	handoff: JsonObject;
	lineage: JsonObject;
}

export interface ValidationRepository {
	publish(
		candidate: ValidationCandidate,
		context: ValidationPublicationContext,
	): Promise<PublishedValidationResult>;
	publishFeedback(
		feedback: JsonObject,
		context: ValidationPublicationContext,
	): Promise<JsonObject>;
}
