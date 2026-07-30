import type {
	CollaborationState,
	SemanticReviewIssue,
	SemanticReviewQuestion,
	SemanticReviewResult,
	SpecificationReviewReceipt,
} from "../contracts/types.ts";
import { schemas } from "../contracts/types.ts";
import { readWorkspaceText, sha256 } from "../execution/execution-store.ts";

interface SemanticReviewEvaluationInput {
	workspaceRoot: string;
	executionId: string;
	candidateContent: string;
	collaboration: CollaborationState;
	review: SpecificationReviewReceipt;
}

const requiredReviewSkills = [
	"criterion-alignment-review",
	"semantic-review",
] as const;

function issue(
	code: SemanticReviewIssue["code"],
	message: string,
	affectedRefs: string[],
	question: string,
	requiresConfirmation = false,
): SemanticReviewIssue {
	return {
		id: `SEM-${code}-${sha256(`${message}|${affectedRefs.join("|")}`).slice(0, 10)}`,
		code,
		message,
		affectedRefs,
		question,
		requiresConfirmation,
	};
}

function present(value: unknown): value is string {
	return typeof value === "string" && value.trim() !== "";
}

function validQuestion(value: unknown): value is SemanticReviewQuestion {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return false;
	}
	const raw = value as Record<string, unknown>;
	return (
		present(raw.id) &&
		present(raw.question) &&
		Array.isArray(raw.affectedRefs) &&
		raw.affectedRefs.length > 0 &&
		raw.affectedRefs.every(present) &&
		(raw.issueId === undefined || present(raw.issueId))
	);
}

async function currentSkillRefs(
	workspaceRoot: string,
): Promise<Array<{ id: string; digest: string }>> {
	return Promise.all(
		requiredReviewSkills.map(async (id) => ({
			id,
			digest: sha256(
				await readWorkspaceText(workspaceRoot, `skills/${id}/SKILL.md`),
			),
		})),
	);
}

function malformedReview(review: SpecificationReviewReceipt): boolean {
	return (
		review.schemaVersion !== schemas.specificationReview ||
		!present(review.executionId) ||
		!present(review.candidateDigest) ||
		(review.status !== "clear" && review.status !== "clarification-required") ||
		(review.profile !== "standard" && review.profile !== "high-assurance") ||
		!Array.isArray(review.reviewPasses) ||
		!Array.isArray(review.criterionChecks) ||
		!Array.isArray(review.semanticIssues) ||
		!Array.isArray(review.groundingIssues) ||
		!Array.isArray(review.questions) ||
		!review.questions.every(validQuestion) ||
		!Array.isArray(review.confirmationRefs) ||
		!review.confirmationRefs.every(present) ||
		!Array.isArray(review.skillRefs) ||
		!present(review.createdAt)
	);
}

function reviewProfileIssues(
	review: SpecificationReviewReceipt,
): SemanticReviewIssue[] {
	const expectedPasses = review.profile === "high-assurance" ? 2 : 1;
	const contextIds = new Set(
		review.reviewPasses.map(({ contextId }) => contextId),
	);
	const malformedPass = review.reviewPasses.some(
		(pass) =>
			!present(pass.id) ||
			!present(pass.contextId) ||
			!["clear", "clarification-required"].includes(pass.status) ||
			!Array.isArray(pass.findingIds) ||
			pass.findingIds.some((id) => !present(id)),
	);
	const expectedFindingIds = new Set([
		...review.semanticIssues.map(({ id }) => id),
		...review.groundingIssues.map(({ id }) => id),
		...review.questions.map(({ issueId, id }) => issueId ?? id),
		...review.criterionChecks
			.filter(({ verdict }) => verdict !== "aligned")
			.map(
				({ criterionRef, verdict }) => `criterion:${criterionRef}:${verdict}`,
			),
	]);
	const actualFindingIds = new Set(
		review.reviewPasses.flatMap(({ findingIds }) => findingIds),
	);
	const unionMismatch =
		expectedFindingIds.size !== actualFindingIds.size ||
		[...expectedFindingIds].some((id) => !actualFindingIds.has(id));
	const statusMismatch =
		(review.status === "clear" &&
			review.reviewPasses.some(({ status }) => status !== "clear")) ||
		(review.status === "clarification-required" &&
			review.reviewPasses.every(({ status }) => status === "clear"));
	if (
		review.reviewPasses.length !== expectedPasses ||
		contextIds.size !== expectedPasses ||
		malformedPass ||
		unionMismatch ||
		statusMismatch
	) {
		return [
			issue(
				"INVALID_SEMANTIC_REVIEW",
				"Specification Review profile has invalid or non-independent review-pass evidence",
				["specification-review.reviewPasses"],
				"请按 review profile 在独立上下文中重新审查，并保留全部 findings 的并集。",
			),
		];
	}
	return [];
}

export async function evaluateSemanticReview(
	input: SemanticReviewEvaluationInput,
): Promise<SemanticReviewResult> {
	const candidateDigest = sha256(input.candidateContent);
	const issues: SemanticReviewIssue[] = [];
	const review = input.review;

	if (malformedReview(review)) {
		issues.push(
			issue(
				"INVALID_SEMANTIC_REVIEW",
				"Specification Review receipt is missing or malformed",
				["specification-review"],
				"请使用 criterion-alignment-review 与 semantic-review 重新生成完整审查回执。",
			),
		);
	} else {
		issues.push(...reviewProfileIssues(review));
		if (
			review.executionId !== input.executionId ||
			review.candidateDigest !== candidateDigest
		) {
			issues.push(
				issue(
					"INVALID_SEMANTIC_REVIEW",
					"Specification Review is stale or belongs to another execution",
					["specification-review"],
					"Candidate 已变化；请基于当前 Candidate 重新执行独立审查。",
				),
			);
		}

		const expectedSkills = await currentSkillRefs(input.workspaceRoot);
		if (
			review.skillRefs.length !== expectedSkills.length ||
			expectedSkills.some(
				(expected) =>
					!review.skillRefs.some(
						(actual) =>
							actual.id === expected.id && actual.digest === expected.digest,
					),
			)
		) {
			issues.push(
				issue(
					"INVALID_SEMANTIC_REVIEW",
					"Specification Review was not produced with the current review Skills",
					["specification-review.skillRefs"],
					"审查 Skill 已变化；请重新执行独立审查。",
				),
			);
		}

		const knownConfirmations = new Set(
			input.collaboration.confirmedDecisions.map(({ id }) => id),
		);
		for (const ref of review.confirmationRefs) {
			if (!knownConfirmations.has(ref)) {
				issues.push(
					issue(
						"UNKNOWN_CONFIRMATION",
						`Specification Review references unknown confirmation ${ref}`,
						[ref],
						`确认引用 ${ref} 不存在；请重新读取 Stage Context 并重新审查。`,
					),
				);
			}
		}

		for (const check of review.criterionChecks) {
			if (
				!present(check.criterionRef) ||
				!Array.isArray(check.verifiesRefs) ||
				check.verifiesRefs.length === 0 ||
				!present(check.rationale) ||
				!Array.isArray(check.evidenceRefs) ||
				![
					"aligned",
					"partial",
					"misaligned",
					"unverifiable",
					"introduces-unconfirmed-meaning",
				].includes(check.verdict)
			) {
				issues.push(
					issue(
						"INVALID_SEMANTIC_REVIEW",
						"Specification Review contains a malformed criterion check",
						[present(check.criterionRef) ? check.criterionRef : "criterion"],
						"请重新审查并为每个 criterion 提供完整判断、理由和依据。",
					),
				);
				continue;
			}
			if (check.verdict !== "aligned") {
				issues.push(
					issue(
						"CRITERION_MISALIGNMENT",
						`${check.criterionRef} is ${check.verdict}: ${check.rationale}`,
						[check.criterionRef, ...check.verifiesRefs],
						`请修订 ${check.criterionRef}，使其能够直接证明所引用的 Requirement 或 Rule，且不引入未确认含义。`,
						true,
					),
				);
			}
		}

		for (const reviewIssue of [
			...review.semanticIssues,
			...review.groundingIssues,
		]) {
			const supportedCode = [
				"NEAR_DUPLICATE_RULE",
				"NEAR_DUPLICATE_CONTENT",
				"VAGUE_CRITERION",
				"UNCONFIRMED_GROUNDING",
			].includes(reviewIssue.code)
				? (reviewIssue.code as SemanticReviewIssue["code"])
				: "INVALID_SEMANTIC_REVIEW";
			issues.push(
				issue(
					supportedCode,
					reviewIssue.message,
					reviewIssue.affectedRefs,
					reviewIssue.question ?? reviewIssue.message,
					Boolean(reviewIssue.question),
				),
			);
		}
		for (const question of review.questions) {
			issues.push({
				id:
					question.issueId ??
					`SEM-QUESTION-${sha256(question.id).slice(0, 10)}`,
				code: "BLOCKING_QUESTION",
				message: question.question,
				affectedRefs: question.affectedRefs,
				question: question.question,
				requiresConfirmation: true,
			});
		}
		if (
			(review.status === "clear" &&
				(review.questions.length > 0 ||
					review.semanticIssues.length > 0 ||
					review.groundingIssues.length > 0 ||
					review.criterionChecks.some(
						({ verdict }) => verdict !== "aligned",
					))) ||
			(review.status === "clarification-required" &&
				review.questions.length === 0)
		) {
			issues.push(
				issue(
					"INVALID_SEMANTIC_REVIEW",
					"Specification Review status contradicts its findings or questions",
					["specification-review.status"],
					"请修正审查状态，使其与 findings 和 questions 一致。",
				),
			);
		}
	}

	const failed = issues.some(({ code }) =>
		["INVALID_SEMANTIC_REVIEW", "UNKNOWN_CONFIRMATION"].includes(code),
	);
	return {
		schemaVersion: "intent-loom.semantic-review-result/v1alpha1",
		executionId: input.executionId,
		candidateDigest,
		status: failed
			? "failed"
			: review.status === "clarification-required" || issues.length > 0
				? "clarification-required"
				: "clear",
		issues,
		confirmationRefs: review.confirmationRefs ?? [],
		createdAt: new Date().toISOString(),
	};
}

export function semanticIssuesToQuestions(
	issues: SemanticReviewIssue[],
): SemanticReviewQuestion[] {
	return issues
		.filter(({ requiresConfirmation }) => requiresConfirmation)
		.map((reviewIssue) => ({
			id: `Q-${reviewIssue.id}`,
			question: reviewIssue.question,
			affectedRefs: reviewIssue.affectedRefs,
			issueId: reviewIssue.id,
		}));
}
