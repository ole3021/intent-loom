import { IntentTestError } from "../kernel/contracts/errors.ts";
import type {
	SpecificationReviewReceipt,
	SpecificationReviewSubmission,
} from "../kernel/contracts/types.ts";
import { schemas } from "../kernel/contracts/types.ts";
import {
	executionPath,
	readExecutionJson,
	readWorkspaceText,
	sha256,
	writeExecutionJson,
} from "../kernel/execution/execution-store.ts";
import { parseYaml } from "../kernel/serialization/yaml.ts";
import { readControlledCandidateContent } from "./artifact-workspace.ts";
import { authorizeToolExecution } from "./authorization.ts";
import type {
	ReadSpecificationReviewInput,
	ReadSpecificationReviewResult,
	WriteSpecificationReviewInput,
} from "./contracts.ts";

const reviewSkillIds = [
	"criterion-alignment-review",
	"semantic-review",
] as const;

function objectValue(value: unknown): Record<string, unknown> | undefined {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

function collectConfirmationRefs(
	value: unknown,
	refs = new Set<string>(),
): Set<string> {
	if (Array.isArray(value)) {
		for (const item of value) collectConfirmationRefs(item, refs);
		return refs;
	}
	const object = objectValue(value);
	if (!object) return refs;
	if (
		typeof object.confirmationRef === "string" &&
		object.confirmationRef.trim() !== ""
	) {
		refs.add(object.confirmationRef);
	}
	for (const child of Object.values(object))
		collectConfirmationRefs(child, refs);
	return refs;
}

function requireSubmission(
	value: unknown,
): asserts value is SpecificationReviewSubmission {
	const root = objectValue(value);
	if (
		!root ||
		(root.status !== "clear" && root.status !== "clarification-required") ||
		(root.profile !== "standard" && root.profile !== "high-assurance") ||
		!Array.isArray(root.reviewPasses) ||
		!Array.isArray(root.criterionChecks) ||
		!Array.isArray(root.semanticIssues) ||
		!Array.isArray(root.groundingIssues) ||
		!Array.isArray(root.questions)
	) {
		throw new IntentTestError(
			"INVALID_SPECIFICATION_REVIEW",
			"Review submission requires status, criterionChecks, semanticIssues, groundingIssues, and questions",
		);
	}
}

export async function writeSpecificationReview(
	input: WriteSpecificationReviewInput,
): Promise<SpecificationReviewReceipt> {
	const { workspaceRoot } = await authorizeToolExecution(
		input,
		"write_specification_review",
	);
	requireSubmission(input.review);
	const candidateContent = await readControlledCandidateContent(
		workspaceRoot,
		input.executionId,
	);
	let candidate: unknown;
	try {
		candidate = parseYaml(candidateContent);
	} catch {
		throw new IntentTestError(
			"INVALID_CANDIDATE",
			"Candidate must be valid YAML before a review can be recorded",
		);
	}
	const skillRefs = await Promise.all(
		reviewSkillIds.map(async (id) => {
			const content = await readWorkspaceText(
				workspaceRoot,
				`skills/${id}/SKILL.md`,
			);
			return { id, digest: sha256(content) };
		}),
	);
	const receipt: SpecificationReviewReceipt = {
		...input.review,
		schemaVersion: schemas.specificationReview,
		executionId: input.executionId,
		candidateDigest: sha256(candidateContent),
		confirmationRefs: [...collectConfirmationRefs(candidate)].sort(),
		skillRefs,
		createdAt: new Date().toISOString(),
	};
	await writeExecutionJson(
		workspaceRoot,
		input.executionId,
		"specification-review.json",
		receipt,
	);
	return receipt;
}

export async function readSpecificationReview(
	input: ReadSpecificationReviewInput,
): Promise<ReadSpecificationReviewResult> {
	const { workspaceRoot } = await authorizeToolExecution(
		input,
		"read_specification_review",
	);
	const review = (await readExecutionJson(
		workspaceRoot,
		input.executionId,
		"specification-review.json",
	)) as unknown as SpecificationReviewReceipt;
	return {
		operation: "read",
		executionId: input.executionId,
		stageId: input.stageId,
		reviewPath: executionPath(input.executionId, "specification-review.json"),
		review,
	};
}
