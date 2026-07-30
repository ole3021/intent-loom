import type {
	IntentInputContent,
	SpecificationCandidateBundle,
	SpecificationReviewSubmission,
} from "../kernel/contracts/types.ts";

export const richIntentInput: IntentInputContent = {
	originalRequest:
		"Create task capabilities with reliable collaboration and a clear Swift experience.",
	references: ["https://example.test/product-brief"],
	attachments: ["product-brief.md"],
	metadata: {
		constraints: ["The title is required"],
		preferences: ["Follow applicable HIG guidance"],
		context: ["Multiple services participate in task creation"],
	},
};

export function validSpecificationCandidate(
	executionId: string,
	intentInput: IntentInputContent = richIntentInput,
): SpecificationCandidateBundle {
	return {
		schemaVersion: "intent-loom.candidate/v1alpha4",
		kind: "SpecificationCandidateBundle",
		executionId,
		stage: "specification",
		reviewProfile: "standard",
		sourceIntentInput: structuredClone(intentInput),
		intent: {
			id: "INT-001",
			objective: "Let users reliably record work",
			expectedOutcome: "Users can create and review tasks",
			value: "Work is captured without losing the user's intent",
			stakeholders: ["Task users"],
			constraints: ["The title is required"],
			assumptions: [],
			openQuestions: [],
			decisions: [],
			businessDiscovery: {
				terms: [
					{
						term: "Task",
						meaning: "A unit of work recorded by a user",
					},
				],
				businessRules: ["A Task title is required"],
				businessEvents: ["Task created"],
				boundaryHints: [
					"Task creation and task review are distinct activities",
				],
			},
		},
		features: [
			{
				id: "FEA-001",
				intentRef: "INT-001",
				title: "Create task",
				problem: "Users need to record a unit of work",
				scope: ["Create a task from a non-empty title"],
				outOfScope: ["Task reminders"],
				requirements: [
					{
						id: "FEA-001-REQ-01",
						statement: "A user can create a task with a title",
						sourceRefs: ["EVD-001"],
					},
				],
				rules: [
					{
						id: "FEA-001-R01",
						statement: "The task title must not be empty",
						sourceRefs: ["EVD-001"],
					},
				],
				acceptanceCriteria: [
					{
						id: "FEA-001-AC01",
						verifies: ["FEA-001-R01"],
						verifiesRequirements: ["FEA-001-REQ-01"],
						statement: "An empty title is rejected with a clear outcome",
						scenario: {
							given: "A user is creating a task",
							when: "The user submits an empty title",
							// biome-ignore lint/suspicious/noThenProperty: The Candidate Contract intentionally uses BDD Given/When/Then.
							then: "The task is not created and the reason is shown",
						},
					},
				],
				scopeRationale:
					"Task creation is one independently reviewable user capability.",
			},
			{
				id: "FEA-002",
				intentRef: "INT-001",
				title: "Review tasks",
				problem: "Users need to see the work they recorded",
				scope: ["Review created tasks"],
				outOfScope: [],
				requirements: [
					{
						id: "FEA-002-REQ-01",
						statement: "A user can review created tasks",
						sourceRefs: ["EVD-001"],
					},
				],
				rules: [
					{
						id: "FEA-002-R01",
						statement: "Each created task remains identifiable",
						sourceRefs: ["EVD-001"],
					},
				],
				acceptanceCriteria: [
					{
						id: "FEA-002-AC01",
						verifies: ["FEA-002-R01"],
						verifiesRequirements: ["FEA-002-REQ-01"],
						statement: "Created tasks are shown with stable identities",
					},
				],
				scopeRationale:
					"Task review is distinct from creation and has its own observable outcome.",
			},
		],
		contexts: [
			{
				id: "CTX-001",
				intentRef: "INT-001",
				title: "Reliable service collaboration",
				goal: "Task workflows recover and converge under asynchronous delivery",
				appliesTo: ["FEA-001", "FEA-002"],
				rules: [
					{
						id: "CTX-001-R01",
						strength: "must",
						statement: "Duplicate delivery must not duplicate business results",
						sourceRefs: ["EVD-001"],
					},
					{
						id: "CTX-001-R02",
						strength: "should",
						statement: "Business state should converge after temporary failure",
						sourceRefs: ["EVD-001"],
					},
				],
				verificationCriteria: [
					{
						id: "CTX-001-VC01",
						verifies: ["CTX-001-R01", "CTX-001-R02"],
						form: "scenario",
						conditions: "Delayed, duplicate delivery and temporary failure",
						expectedOutcome:
							"The workflow recovers without duplicate business results",
						evidence: "Future integration and recovery scenario evidence",
					},
					{
						id: "CTX-001-VC02",
						verifies: ["CTX-001-R02"],
						form: "review",
						conditions: "Solution explains convergence and recovery",
						expectedOutcome: "The recovery path is explicit and reviewable",
						evidence: "Future architecture review or ADR",
					},
					{
						id: "CTX-001-VC03",
						verifies: ["CTX-001-R01"],
						form: "measure",
						conditions: "The user-confirmed reliability measurement window",
						expectedOutcome: "The confirmed reliability target is met",
						evidence: "Future reproducible reliability measurements",
					},
				],
				scopeRationale:
					"Reliability applies across task creation and review capabilities.",
			},
			{
				id: "CTX-002",
				intentRef: "INT-001",
				title: "Swift experience direction",
				goal: "Keep the product clear and aligned with platform conventions",
				appliesTo: ["product"],
				rules: [
					{
						id: "CTX-002-R01",
						strength: "preference",
						statement:
							"Use a restrained glass direction without reducing clarity",
						sourceRefs: ["EVD-001"],
					},
				],
				verificationCriteria: [
					{
						id: "CTX-002-VC01",
						verifies: ["CTX-002-R01"],
						form: "experience",
						conditions: "Core journeys and accessibility states are reviewed",
						expectedOutcome: "Visual direction remains clear and accessible",
						evidence: "Future experience and accessibility review",
					},
				],
				scopeRationale:
					"The experience direction applies consistently across the product.",
			},
			{
				id: "CTX-003",
				intentRef: "INT-001",
				title: "External compatibility",
				goal: "Keep observable external behavior compatible",
				appliesTo: ["FEA-002"],
				rules: [
					{
						id: "CTX-003-R01",
						strength: "must",
						statement: "External task identities remain compatible",
						sourceRefs: ["EVD-001"],
					},
				],
				verificationCriteria: [
					{
						id: "CTX-003-VC01",
						verifies: ["CTX-003-R01"],
						form: "contract",
						conditions: "External identity behavior is compared",
						expectedOutcome: "Existing identities remain interpretable",
						evidence: "Future contract validation evidence",
					},
				],
				scopeRationale:
					"Compatibility constrains externally observable task review behavior.",
			},
		],
		formalization: {
			specificationId: "spec-task-management",
			title: "Task management",
		},
		grounding: {
			evidence: [
				{
					id: "EVD-001",
					sourceRef: "intent-input:originalRequest",
					summary:
						"The original Intent requests task capabilities, reliable collaboration, and a clear Swift experience.",
					quote: intentInput.originalRequest,
				},
			],
			entries: [
				{
					id: "GRD-001",
					affectedRefs: [
						"FEA-001-REQ-01",
						"FEA-001-R01",
						"FEA-002-REQ-01",
						"FEA-002-R01",
						"CTX-001-R01",
						"CTX-001-R02",
						"CTX-002-R01",
						"CTX-003-R01",
					],
					origin: "explicit",
					status: "confirmed",
					sourceRefs: ["EVD-001"],
					rationale:
						"These statements directly decompose the capabilities and constraints named by the original Intent.",
				},
			],
		},
	};
}

export function validSpecificationReviewSubmission(
	candidate: SpecificationCandidateBundle,
): SpecificationReviewSubmission {
	return {
		profile: "standard",
		reviewPasses: [
			{
				id: "PASS-001",
				contextId: "review-context-001",
				status: "clear",
				findingIds: [],
			},
		],
		status: "clear",
		criterionChecks: [
			...candidate.features.flatMap((feature) =>
				feature.acceptanceCriteria.map((criterion) => ({
					criterionRef: criterion.id,
					verifiesRefs: [
						...criterion.verifies,
						...criterion.verifiesRequirements,
					],
					verdict: "aligned" as const,
					rationale:
						"The observable criterion directly proves its linked requirement and rule.",
					evidenceRefs: ["EVD-001"],
				})),
			),
			...candidate.contexts.flatMap((context) =>
				context.verificationCriteria.map((criterion) => ({
					criterionRef: criterion.id,
					verifiesRefs: [...criterion.verifies],
					verdict: "aligned" as const,
					rationale:
						"The proof condition directly evaluates its linked Context rule.",
					evidenceRefs: ["EVD-001"],
				})),
			),
		],
		semanticIssues: [],
		groundingIssues: [],
		questions: [],
	};
}

export function synchronizeReviewPassEvidence(
	review: SpecificationReviewSubmission,
	profile: "standard" | "high-assurance" = review.profile,
): SpecificationReviewSubmission {
	review.profile = profile;
	const findingIds = [
		...review.semanticIssues.map(({ id }) => id),
		...review.groundingIssues.map(({ id }) => id),
		...review.questions.map(({ issueId, id }) => issueId ?? id),
		...review.criterionChecks
			.filter(({ verdict }) => verdict !== "aligned")
			.map(
				({ criterionRef, verdict }) => `criterion:${criterionRef}:${verdict}`,
			),
	];
	review.reviewPasses = Array.from(
		{ length: profile === "high-assurance" ? 2 : 1 },
		(_, index) => ({
			id: `PASS-${String(index + 1).padStart(3, "0")}`,
			contextId: `review-context-${String(index + 1).padStart(3, "0")}`,
			status: review.status,
			findingIds: [...new Set(findingIds)],
		}),
	);
	return review;
}
