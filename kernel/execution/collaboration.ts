import { randomUUID } from "node:crypto";

import { IntentTestError } from "../contracts/errors.ts";
import type {
	ClarificationDecision,
	CollaborationState,
	SemanticReviewQuestion,
} from "../contracts/types.ts";
import { readExecutionJson, writeExecutionJson } from "./execution-store.ts";

export interface ClarificationResponseInput {
	questionId: string;
	summary: string;
	answer: string;
	resolution:
		| "accepted-derived"
		| "rejected-derived"
		| "clarified"
		| "confirmed-separate";
}

function requiredText(value: unknown, label: string): string {
	if (typeof value !== "string" || value.trim() === "") {
		throw new IntentTestError(
			"INVALID_CLARIFICATION",
			`${label} must be a non-empty string`,
		);
	}
	return value;
}

function parseQuestion(value: unknown, label: string): SemanticReviewQuestion {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new IntentTestError(
			"INVALID_COLLABORATION_STATE",
			`${label} must be an object`,
		);
	}
	const raw = value as Record<string, unknown>;
	const affectedRefs = raw.affectedRefs;
	if (
		!Array.isArray(affectedRefs) ||
		affectedRefs.some((ref) => typeof ref !== "string" || ref.trim() === "")
	) {
		throw new IntentTestError(
			"INVALID_COLLABORATION_STATE",
			`${label}.affectedRefs must be a string array`,
		);
	}
	return {
		id: requiredText(raw.id, `${label}.id`),
		question: requiredText(raw.question, `${label}.question`),
		affectedRefs: affectedRefs as string[],
		...(raw.issueId === undefined
			? {}
			: { issueId: requiredText(raw.issueId, `${label}.issueId`) }),
	};
}

function parseDecision(value: unknown, label: string): ClarificationDecision {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new IntentTestError(
			"INVALID_COLLABORATION_STATE",
			`${label} must be an object`,
		);
	}
	const raw = value as Record<string, unknown>;
	if (
		raw.resolution !== "accepted-derived" &&
		raw.resolution !== "rejected-derived" &&
		raw.resolution !== "clarified" &&
		raw.resolution !== "confirmed-separate"
	) {
		throw new IntentTestError(
			"INVALID_COLLABORATION_STATE",
			`${label}.resolution is not supported`,
		);
	}
	const affectedRefs = raw.affectedRefs;
	if (
		!Array.isArray(affectedRefs) ||
		affectedRefs.length === 0 ||
		affectedRefs.some((ref) => typeof ref !== "string" || ref.trim() === "")
	) {
		throw new IntentTestError(
			"INVALID_COLLABORATION_STATE",
			`${label}.affectedRefs must be a non-empty string array`,
		);
	}
	return {
		id: requiredText(raw.id, `${label}.id`),
		questionId: requiredText(raw.questionId, `${label}.questionId`),
		issueId: requiredText(raw.issueId, `${label}.issueId`),
		summary: requiredText(raw.summary, `${label}.summary`),
		question: requiredText(raw.question, `${label}.question`),
		rawAnswer: requiredText(raw.rawAnswer, `${label}.rawAnswer`),
		affectedRefs: affectedRefs as string[],
		resolution: raw.resolution,
		confirmedAt: requiredText(raw.confirmedAt, `${label}.confirmedAt`),
	};
}

export async function initializeCollaborationState(
	workspaceRoot: string,
	executionId: string,
): Promise<CollaborationState> {
	const state: CollaborationState = {
		schemaVersion: "intent-loom.collaboration/v1alpha1",
		executionId,
		pendingQuestions: [],
		confirmedDecisions: [],
	};
	await writeExecutionJson(
		workspaceRoot,
		executionId,
		"collaboration.json",
		state,
	);
	return state;
}

export async function readCollaborationState(
	workspaceRoot: string,
	executionId: string,
): Promise<CollaborationState> {
	const raw = await readExecutionJson(
		workspaceRoot,
		executionId,
		"collaboration.json",
	);
	if (
		raw.schemaVersion !== "intent-loom.collaboration/v1alpha1" ||
		raw.executionId !== executionId ||
		!Array.isArray(raw.pendingQuestions) ||
		!Array.isArray(raw.confirmedDecisions)
	) {
		throw new IntentTestError(
			"INVALID_COLLABORATION_STATE",
			"Collaboration state does not match the prepared execution",
		);
	}
	return {
		schemaVersion: "intent-loom.collaboration/v1alpha1",
		executionId,
		pendingQuestions: raw.pendingQuestions.map((question, index) =>
			parseQuestion(question, `pendingQuestions[${index}]`),
		),
		confirmedDecisions: raw.confirmedDecisions.map((decision, index) =>
			parseDecision(decision, `confirmedDecisions[${index}]`),
		),
	};
}

export async function synchronizePendingQuestions(
	workspaceRoot: string,
	executionId: string,
	questions: SemanticReviewQuestion[],
): Promise<CollaborationState> {
	const state = await readCollaborationState(workspaceRoot, executionId);
	const answeredQuestionIds = new Set(
		state.confirmedDecisions.map(({ questionId }) => questionId),
	);
	const pendingQuestions = questions.filter(
		({ id }) => !answeredQuestionIds.has(id),
	);
	const next: CollaborationState = { ...state, pendingQuestions };
	await writeExecutionJson(
		workspaceRoot,
		executionId,
		"collaboration.json",
		next,
	);
	return next;
}

export async function recordClarificationResponses(
	workspaceRoot: string,
	executionId: string,
	responses: ClarificationResponseInput[],
): Promise<CollaborationState> {
	if (responses.length === 0) {
		throw new IntentTestError(
			"INVALID_CLARIFICATION",
			"At least one clarification response is required",
		);
	}
	const state = await readCollaborationState(workspaceRoot, executionId);
	const pendingById = new Map(
		state.pendingQuestions.map((question) => [question.id, question]),
	);
	const seenQuestionIds = new Set<string>();
	const decisions = [...state.confirmedDecisions];
	for (const [index, response] of responses.entries()) {
		const questionId = requiredText(
			response.questionId,
			`responses[${index}].questionId`,
		);
		if (seenQuestionIds.has(questionId)) {
			throw new IntentTestError(
				"INVALID_CLARIFICATION",
				`Duplicate clarification response for ${questionId}`,
			);
		}
		seenQuestionIds.add(questionId);
		const question = pendingById.get(questionId);
		if (!question) {
			throw new IntentTestError(
				"CLARIFICATION_NOT_PENDING",
				`Clarification question is not pending: ${questionId}`,
			);
		}
		if (
			response.resolution !== "accepted-derived" &&
			response.resolution !== "rejected-derived" &&
			response.resolution !== "clarified" &&
			response.resolution !== "confirmed-separate"
		) {
			throw new IntentTestError(
				"INVALID_CLARIFICATION",
				`responses[${index}].resolution is not supported`,
			);
		}
		decisions.push({
			id: `CONF-${randomUUID().slice(0, 8)}`,
			questionId,
			issueId: question.issueId ?? `ISSUE-${question.id}`,
			summary: requiredText(response.summary, `responses[${index}].summary`),
			question: question.question,
			rawAnswer: requiredText(response.answer, `responses[${index}].answer`),
			affectedRefs: [...question.affectedRefs],
			resolution: response.resolution,
			confirmedAt: new Date().toISOString(),
		});
	}
	const next: CollaborationState = {
		...state,
		pendingQuestions: state.pendingQuestions.filter(
			({ id }) => !seenQuestionIds.has(id),
		),
		confirmedDecisions: decisions,
	};
	await writeExecutionJson(
		workspaceRoot,
		executionId,
		"collaboration.json",
		next,
	);
	return next;
}

export async function retainReferencedConfirmations(
	workspaceRoot: string,
	executionId: string,
	confirmationRefs: string[],
): Promise<CollaborationState> {
	const state = await readCollaborationState(workspaceRoot, executionId);
	const retained = new Set(confirmationRefs);
	const next: CollaborationState = {
		...state,
		pendingQuestions: [],
		confirmedDecisions: state.confirmedDecisions.filter(({ id }) =>
			retained.has(id),
		),
	};
	await writeExecutionJson(
		workspaceRoot,
		executionId,
		"collaboration.json",
		next,
	);
	return next;
}
