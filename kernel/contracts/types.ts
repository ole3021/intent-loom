/** Shared contracts used by the Kernel facade and focused runtime modules. */
export const schemas = {
	workflow: "intent-loom.workflow/v1alpha1",
	stage: "intent-loom.stage/v1alpha3",
	artifact: "intent-loom.artifact/v1alpha2",
	gate: "intent-loom.gate/v1alpha1",
	candidate: "intent-loom.candidate/v1alpha4",
	specificationReview: "intent-loom.specification-review/v1alpha1",
} as const;

export type RecordValue = Record<string, unknown>;
export type ArtifactCardinality = "one" | "zero-or-more";

export interface StageBinding {
	stageRef?: string;
	agentRef: string;
	gateRef: string;
}

export interface WorkflowDefinition {
	schemaVersion: string;
	id: string;
	stages: Record<string, StageBinding>;
	routes: Record<string, { sequence: string[] }>;
}

export interface LoadedWorkflow {
	definition: WorkflowDefinition;
	path: string;
	digest: string;
}

export interface AgentDefinition {
	name: string;
	description: string;
	skills: string[];
	tools: string[];
	instructions: string;
}

export interface ArtifactDefinition {
	schemaVersion: string;
	id: string;
	kind: string;
	idPrefix?: string;
	members: Record<string, ArtifactMemberDefinition>;
}

export interface ArtifactMemberDefinition {
	artifactRef: string;
	cardinality: ArtifactCardinality;
	absenceReasonField?: string;
}

export interface ArtifactSlotDefinition {
	artifactRef: string;
	cardinality: ArtifactCardinality;
}

export interface StageContractDefinition {
	schemaVersion: string;
	id: string;
	tools: string[];
	input: ArtifactSlotDefinition[];
	candidateOutput: ArtifactSlotDefinition[];
	formalOutput: ArtifactSlotDefinition[];
}

export interface GateDefinition {
	schemaVersion: string;
	id: string;
	stage: string;
	candidate: {
		artifactRef: string;
		kind: string;
	};
	validators: Array<{ id: string }>;
	approval: { required: boolean };
	apply: { enabled: boolean };
}

export interface LoadedResource<T> {
	definition: T;
	ref: string;
	path: string;
	digest: string;
}

export interface ExecutionRequestRecord extends RecordValue {
	schemaVersion: "intent-loom.execution-request/v1alpha3";
	executionId: string;
	idempotencyKey: string;
	operation: "test" | "feature";
	workflow: {
		id: string;
		path: string;
	};
	route: string;
	stage: string;
	intentInput: IntentInputContent;
	interactionMode: "review-first";
	createdAt: string;
}

export interface IntentInputMetadata {
	constraints?: string[];
	preferences?: string[];
	context?: string[];
}

export interface IntentInputContent {
	originalRequest: string;
	references?: string[];
	attachments?: string[];
	metadata?: IntentInputMetadata;
}

export interface SpecificationIntent {
	id: string;
	objective: string;
	expectedOutcome: string;
	value: string;
	stakeholders: string[];
	constraints: string[];
	assumptions: string[];
	openQuestions: SpecificationOpenQuestion[];
	decisions: SpecificationDecision[];
	businessDiscovery: {
		terms: Array<{ term: string; meaning: string }>;
		businessRules: string[];
		businessEvents: string[];
		boundaryHints: string[];
	};
}

export interface SpecificationOpenQuestion {
	id: string;
	question: string;
	affectedRefs: string[];
	status: "open" | "resolved";
	issueId?: string;
	confirmationRef?: string;
	resolution?: string;
}

export interface GroundedSpecificationStatement {
	id: string;
	statement: string;
	sourceRefs: string[];
	confirmationRef?: string;
}

export interface SpecificationDecision extends GroundedSpecificationStatement {}

export interface SpecificationRule {
	id: string;
	statement: string;
	sourceRefs: string[];
	confirmationRef?: string;
}

export interface FeatureAcceptanceCriterion {
	id: string;
	verifies: string[];
	verifiesRequirements: string[];
	statement: string;
	scenario?: {
		given: string;
		when: string;
		then: string;
	};
}

export interface SpecificationFeature {
	id: string;
	intentRef: string;
	title: string;
	problem: string;
	scope: string[];
	outOfScope: string[];
	scopeRationale: string;
	requirements: GroundedSpecificationStatement[];
	rules: SpecificationRule[];
	acceptanceCriteria: FeatureAcceptanceCriterion[];
}

export type ContextRuleStrength = "must" | "should" | "preference";
export type VerificationCriterionForm =
	| "scenario"
	| "measure"
	| "review"
	| "experience"
	| "contract";

export interface ContextRule extends SpecificationRule {
	strength: ContextRuleStrength;
}

export interface ContextVerificationCriterion {
	id: string;
	verifies: string[];
	form: VerificationCriterionForm;
	conditions: string;
	expectedOutcome: string;
	evidence: string;
}

export interface SpecificationContext {
	id: string;
	intentRef: string;
	title: string;
	goal: string;
	appliesTo: string[];
	rules: ContextRule[];
	verificationCriteria: ContextVerificationCriterion[];
	scopeRationale: string;
}

export interface SemanticReviewQuestion {
	id: string;
	question: string;
	affectedRefs: string[];
	issueId?: string;
}

export interface GroundingEvidence {
	id: string;
	sourceRef: string;
	summary: string;
	quote?: string;
}

export type GroundingOrigin = "explicit" | "derived" | "unresolved";
export type GroundingStatus = "confirmed" | "pending" | "rejected";

export interface GroundingEntry {
	id: string;
	affectedRefs: string[];
	origin: GroundingOrigin;
	status: GroundingStatus;
	sourceRefs: string[];
	rationale: string;
	question?: string;
	confirmationRef?: string;
}

export interface SpecificationGrounding {
	evidence: GroundingEvidence[];
	entries: GroundingEntry[];
}

/** Metadata proposed in a feature Candidate and validated before formalization. */
export interface SpecificationFormalizationMetadata {
	specificationId: string;
	title: string;
}

export interface SpecificationCandidateBundle {
	schemaVersion: typeof schemas.candidate;
	kind: "SpecificationCandidateBundle";
	executionId: string;
	stage: "specification";
	reviewProfile: "standard" | "high-assurance";
	sourceIntentInput: IntentInputContent;
	intent: SpecificationIntent;
	features: SpecificationFeature[];
	contexts: SpecificationContext[];
	grounding: SpecificationGrounding;
	formalization?: SpecificationFormalizationMetadata;
	featureAbsenceReason?: string;
	contextAbsenceReason?: string;
}

export interface ClarificationDecision {
	id: string;
	questionId: string;
	issueId: string;
	summary: string;
	question: string;
	rawAnswer: string;
	affectedRefs: string[];
	resolution:
		| "accepted-derived"
		| "rejected-derived"
		| "clarified"
		| "confirmed-separate";
	confirmedAt: string;
}

export interface CollaborationState {
	schemaVersion: "intent-loom.collaboration/v1alpha1";
	executionId: string;
	pendingQuestions: SemanticReviewQuestion[];
	confirmedDecisions: ClarificationDecision[];
}

export interface SemanticReviewIssue {
	id: string;
	code:
		| "BLOCKING_QUESTION"
		| "NEAR_DUPLICATE_RULE"
		| "NEAR_DUPLICATE_CONTENT"
		| "VAGUE_CRITERION"
		| "CRITERION_MISALIGNMENT"
		| "UNCONFIRMED_GROUNDING"
		| "INVALID_SEMANTIC_REVIEW"
		| "UNKNOWN_CONFIRMATION";
	message: string;
	affectedRefs: string[];
	question: string;
	requiresConfirmation: boolean;
}

export type CriterionAlignmentVerdict =
	| "aligned"
	| "partial"
	| "misaligned"
	| "unverifiable"
	| "introduces-unconfirmed-meaning";

export interface CriterionAlignmentCheck {
	criterionRef: string;
	verifiesRefs: string[];
	verdict: CriterionAlignmentVerdict;
	rationale: string;
	evidenceRefs: string[];
}

export interface SpecificationReviewIssue {
	id: string;
	code: string;
	message: string;
	affectedRefs: string[];
	question?: string;
}

export interface SpecificationReviewSubmission {
	profile: "standard" | "high-assurance";
	reviewPasses: Array<{
		id: string;
		contextId: string;
		status: "clear" | "clarification-required";
		findingIds: string[];
	}>;
	status: "clear" | "clarification-required";
	criterionChecks: CriterionAlignmentCheck[];
	semanticIssues: SpecificationReviewIssue[];
	groundingIssues: SpecificationReviewIssue[];
	questions: SemanticReviewQuestion[];
}

export interface SpecificationReviewReceipt
	extends SpecificationReviewSubmission {
	schemaVersion: typeof schemas.specificationReview;
	executionId: string;
	candidateDigest: string;
	confirmationRefs: string[];
	skillRefs: Array<{ id: string; digest: string }>;
	createdAt: string;
}

export interface SemanticReviewResult {
	schemaVersion: "intent-loom.semantic-review-result/v1alpha1";
	executionId: string;
	candidateDigest: string;
	status: "clear" | "clarification-required" | "failed";
	issues: SemanticReviewIssue[];
	confirmationRefs: string[];
	createdAt: string;
}

export interface SnapshotEntry {
	ref: string;
	path: string;
	digest: string;
}

export interface RuntimeSnapshot {
	schemaVersion: "intent-loom.runtime-snapshot/v1alpha1";
	workflow: SnapshotEntry;
	resources: SnapshotEntry[];
}

export interface ValidatorResult {
	id: string;
	status: "passed" | "failed";
	errors: string[];
}

export interface GateResult {
	schemaVersion: "intent-loom.gate-result/v1alpha1";
	executionId: string;
	stage: string;
	candidateDigest: string;
	status: "passed" | "failed";
	validatorResults: ValidatorResult[];
	createdAt: string;
}

export interface PrepareIntentTestInput {
	workspaceRoot: string;
	intent: string | IntentInputContent;
	workflowId?: string;
	route?: string;
}

export interface PrepareIntentTestResult {
	status: "prepared";
	executionId: string;
	route: string;
	stage: string;
	modelRequestPath: string;
	candidatePath: string;
	specificationReviewPath: string;
	completeCommand: string;
}

export interface PrepareIntentFeatureResult extends PrepareIntentTestResult {
	operation: "feature";
	remainingStages: ["solution", "delivery", "verification"];
}

export interface CompleteIntentTestInput {
	workspaceRoot: string;
	executionId: string;
}

interface CompleteSpecificationBase {
	executionId: string;
	candidatePath: string;
	specificationReviewPath: string;
	specificationReview: SpecificationReviewReceipt;
	semanticReviewResultPath: string;
	semanticReviewResult: SemanticReviewResult;
}

export interface ClarificationRequiredResult extends CompleteSpecificationBase {
	status: "clarification-required";
	executionStatus: "WAITING_FOR_CLARIFICATION";
	pendingAction: {
		kind: "answer-clarification";
		message: string;
	};
}

export interface SemanticReviewFailedResult extends CompleteSpecificationBase {
	status: "semantic-review-failed";
	executionStatus: "BLOCKED";
	pendingAction: {
		kind: "revise-semantic-review";
		message: string;
	};
}

export interface CandidateValidationResult extends CompleteSpecificationBase {
	status: "candidate-ready" | "blocked";
	executionStatus: "PENDING" | "BLOCKED";
	gateResultPath: string;
	gateResult: GateResult;
	pendingAction: {
		kind: "review-candidate" | "revise-candidate";
		message: string;
	};
}

export type CompleteIntentTestResult =
	| ClarificationRequiredResult
	| SemanticReviewFailedResult
	| CandidateValidationResult;

export interface FormalArtifactLocation {
	kind: "IntentArtifact" | "FeatureArtifact" | "ContextArtifact";
	id: string;
	path: string;
	digest: string;
}

export interface FormalizationRevision {
	id: "r1";
	title: string;
	sourceExecution: {
		executionId: string;
		candidatePath: string;
		candidateDigest: string;
	};
	artifacts: FormalArtifactLocation[];
	createdAt: string;
}

export interface FormalizationResult {
	schemaVersion: "intent-loom.formalization-result/v1alpha1";
	executionId: string;
	specificationId: string;
	title: string;
	revisionId: "r1";
	candidatePath: string;
	candidateDigest: string;
	specificationReviewPath: string;
	semanticReviewResultPath: string;
	gateResultPath: string;
	manifestPath: string;
	artifacts: FormalArtifactLocation[];
	revisions: FormalizationRevision[];
	remainingStages: ["solution", "delivery", "verification"];
	createdAt: string;
}

export interface CompleteIntentFeatureResult {
	status: "specification-formalized";
	executionId: string;
	executionStatus: "FORMALIZED";
	candidatePath: string;
	specificationReviewPath: string;
	specificationReview: SpecificationReviewReceipt;
	semanticReviewResultPath: string;
	semanticReviewResult: SemanticReviewResult;
	gateResultPath: string;
	gateResult: GateResult;
	formalizationResultPath: string;
	formalization: FormalizationResult;
	pendingAction: {
		kind: "continue-workflow";
		message: string;
	};
}
