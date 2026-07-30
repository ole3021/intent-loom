import type {
	AgentDefinition,
	ArtifactDefinition,
	ArtifactSlotDefinition,
	ClarificationDecision,
	CollaborationState,
	FormalizationResult,
	GateDefinition,
	IntentInputContent,
	SemanticReviewQuestion,
	SpecificationReviewReceipt,
	SpecificationReviewSubmission,
	StageContractDefinition,
	WorkflowDefinition,
} from "../kernel/contracts/types.ts";
import type { ClarificationResponseInput } from "../kernel/execution/collaboration.ts";

export const toolResultSchemas = {
	stageContext: "intent-loom.tool.stage-context-result/v1alpha1",
	artifactWorkspace: "intent-loom.tool.artifact-workspace-result/v1alpha1",
	collaboration: "intent-loom.tool.collaboration-result/v1alpha1",
} as const;

export interface ToolExecutionInput {
	workspaceRoot: string;
	executionId: string;
	stageId: string;
}

export interface BoundDefinition<T> {
	ref: string;
	path: string;
	digest: string;
	definition: T;
}

export interface StageInputArtifact {
	artifactRef: string;
	cardinality: ArtifactSlotDefinition["cardinality"];
	value: IntentInputContent;
	provenance: {
		path: string;
		digest: string;
	};
}

export interface StageInputsSection {
	kind: "stage-inputs";
	items: StageInputArtifact[];
}

export interface ApplicableContextsSection {
	kind: "applicable-contexts";
	items: [];
	availability: "not-present-in-current-stage-input";
}

export interface BoundDefinitionsSection {
	kind: "bound-definitions";
	workflow: BoundDefinition<WorkflowDefinition>;
	stage: BoundDefinition<StageContractDefinition>;
	agent: BoundDefinition<AgentDefinition>;
	gate: BoundDefinition<GateDefinition>;
	artifacts: Array<BoundDefinition<ArtifactDefinition>>;
}

export interface DecisionsAndQuestionsSection {
	kind: "decisions-and-questions";
	confirmedDecisions: ClarificationDecision[];
	pendingQuestions: SemanticReviewQuestion[];
	availability: "persisted";
}

export interface ScopedSourcesSection {
	kind: "scoped-sources";
	items: [];
	availability: "not-implemented";
}

export interface StageContextPack {
	schemaVersion: typeof toolResultSchemas.stageContext;
	executionId: string;
	stageId: string;
	sections: [
		StageInputsSection,
		ApplicableContextsSection,
		BoundDefinitionsSection,
		DecisionsAndQuestionsSection,
		ScopedSourcesSection,
	];
	limitations: string[];
}

export interface CandidateWorkspaceLocation {
	schemaVersion: typeof toolResultSchemas.artifactWorkspace;
	executionId: string;
	stageId: string;
	candidatePath: string;
	candidateDigest: string;
	byteLength: number;
}

export interface ReadCandidateResult extends CandidateWorkspaceLocation {
	operation: "read";
	candidateContent: string;
}

export interface WriteCandidateInput extends ToolExecutionInput {
	candidateContent: string;
}

export interface WriteCandidateResult extends CandidateWorkspaceLocation {
	operation: "write";
}

export type ValidateCandidateInput = ToolExecutionInput;

export interface WriteSpecificationReviewInput extends ToolExecutionInput {
	review: SpecificationReviewSubmission;
}

export type ReadSpecificationReviewInput = ToolExecutionInput;

export interface ReadSpecificationReviewResult {
	operation: "read";
	executionId: string;
	stageId: string;
	reviewPath: string;
	review: SpecificationReviewReceipt;
}

export interface RecordClarificationInput extends ToolExecutionInput {
	responses: ClarificationResponseInput[];
}

export interface RecordClarificationResult {
	schemaVersion: typeof toolResultSchemas.collaboration;
	operation: "record-clarification";
	executionId: string;
	stageId: string;
	state: CollaborationState;
}

export type FormalizeCandidateInput = ToolExecutionInput;
export type FormalizeCandidateResult = FormalizationResult;
