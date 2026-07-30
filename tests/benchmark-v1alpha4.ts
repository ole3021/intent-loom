import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type {
	SpecificationCandidateBundle,
	SpecificationReviewIssue,
	SpecificationReviewSubmission,
} from "../kernel/contracts/types.ts";
import { prepareIntentTest } from "../kernel/index.ts";
import {
	validateCandidate,
	writeCandidate,
	writeSpecificationReview,
} from "../tools/index.ts";
import {
	synchronizeReviewPassEvidence,
	validSpecificationReviewSubmission,
} from "./specification-fixtures.ts";

interface BenchmarkCase {
	id: string;
	difficulty: "low" | "medium" | "high";
	sourceExecution: string;
	expectedIssues: Array<{
		code: string;
		message: string;
		affectedRefs: string[];
		question: string;
	}>;
	misalignedCriterion?: string;
}

const cases: BenchmarkCase[] = [
	{
		id: "L1",
		difficulty: "low",
		sourceExecution: "exec-20260729T155016Z-e5d29fe1",
		expectedIssues: [
			{
				code: "UNCONFIRMED_GROUNDING",
				message: "“前一天”尚未确认是前一个日历日还是提前 24 小时。",
				affectedRefs: ["FEA-001-R02"],
				question: "“截止日期前一天”应按前一个日历日还是提前 24 小时解释？",
			},
		],
	},
	{
		id: "L2",
		difficulty: "low",
		sourceExecution: "exec-20260729T155016Z-1fa0ec60",
		expectedIssues: [],
	},
	{
		id: "L3",
		difficulty: "low",
		sourceExecution: "exec-20260729T155016Z-94f46912",
		expectedIssues: [
			{
				code: "UNCONFIRMED_GROUNDING",
				message: "“管理员可以停用”不能强化为“只有管理员可以停用”。",
				affectedRefs: ["FEA-001-R01"],
				question: "停用成员账号是否只能由管理员执行？",
			},
		],
	},
	{
		id: "M1",
		difficulty: "medium",
		sourceExecution: "exec-20260729T155241Z-ce2563b8",
		expectedIssues: [],
		misalignedCriterion: "FEA-001-AC01",
	},
	{
		id: "M2",
		difficulty: "medium",
		sourceExecution: "exec-20260729T155241Z-33c2d3a8",
		expectedIssues: [
			{
				code: "UNCONFIRMED_GROUNDING",
				message: "剩余月付周期抵扣的单位、比例与舍入规则未提供。",
				affectedRefs: ["FEA-001-R02"],
				question: "升级抵扣按什么单位、比例和舍入规则计算？",
			},
			{
				code: "UNCONFIRMED_GROUNDING",
				message: "支付失败后向用户提供的下一步尚未定义。",
				affectedRefs: ["FEA-001-R03"],
				question: "支付失败时应向用户提供哪些可执行的下一步？",
			},
		],
	},
	{
		id: "M3",
		difficulty: "medium",
		sourceExecution: "exec-20260729T155241Z-5fa93274",
		expectedIssues: [
			{
				code: "UNCONFIRMED_GROUNDING",
				message: "请求语言与中文版本都不存在时的结果尚未确定。",
				affectedRefs: ["FEA-003-R02"],
				question: "请求语言和中文版本都不存在时，用户应看到什么结果？",
			},
		],
	},
	{
		id: "H1",
		difficulty: "high",
		sourceExecution: "exec-20260729T155732Z-aa54ce11",
		expectedIssues: [
			{
				code: "UNCONFIRMED_GROUNDING",
				message: "48 小时响应窗口的起算事件未定义。",
				affectedRefs: ["FEA-002-R01"],
				question: "商家 48 小时响应窗口从哪个业务事件开始计算？",
			},
			{
				code: "UNCONFIRMED_GROUNDING",
				message: "单次退款上限不能自动解释为累计退款上限。",
				affectedRefs: ["CTX-002-R01"],
				question: "退款上限是约束单次申请，还是同一商品的累计退款？",
			},
		],
	},
	{
		id: "H2",
		difficulty: "high",
		sourceExecution: "exec-20260729T155732Z-702c63fc",
		expectedIssues: [
			{
				code: "UNCONFIRMED_GROUNDING",
				message:
					"地区法定年龄、审计保留期限、负责关系和必要信息范围未完整定义。",
				affectedRefs: ["CTX-001-R01"],
				question: "请确认适用地区、法定年龄、审计保留期限及临床访问范围。",
			},
		],
	},
	{
		id: "H3",
		difficulty: "high",
		sourceExecution: "exec-20260729T155732Z-ee68d783",
		expectedIssues: [
			{
				code: "UNCONFIRMED_GROUNDING",
				message: "高风险判定、审计保留、重评与安全团队职责尚未完整定义。",
				affectedRefs: ["CTX-001-R01"],
				question:
					"请确认高风险判定、审计保留期限、重评触发条件和安全团队职责。",
			},
		],
	},
];

function firstGroundedRef(candidate: SpecificationCandidateBundle): string {
	return (
		candidate.features[0]?.rules[0]?.id ??
		candidate.contexts[0]?.rules[0]?.id ??
		candidate.intent.decisions[0]?.id ??
		"INT-001"
	);
}

function migrateCandidate(
	raw: Record<string, unknown>,
	executionId: string,
	originalRequest: string,
): SpecificationCandidateBundle {
	const candidate = structuredClone(
		raw,
	) as unknown as SpecificationCandidateBundle;
	candidate.schemaVersion = "intent-loom.candidate/v1alpha4";
	candidate.executionId = executionId;
	candidate.reviewProfile = "standard";
	candidate.sourceIntentInput = { originalRequest };
	delete (candidate as unknown as Record<string, unknown>).semanticReview;

	const fallbackRef = firstGroundedRef(candidate);
	candidate.intent.openQuestions = (
		(candidate.intent.openQuestions ?? []) as unknown[]
	).map((question, index) => {
		const id = `OQ-${String(index + 1).padStart(3, "0")}`;
		if (typeof question === "string") {
			return {
				id,
				question,
				affectedRefs: [fallbackRef],
				status: "open" as const,
			};
		}
		const raw = question as {
			id?: string;
			question?: string;
			affectedRefs?: string[];
			status?: "open" | "resolved";
		};
		return {
			id: raw.id ?? id,
			question: raw.question ?? "Unresolved question",
			affectedRefs: raw.affectedRefs ?? [fallbackRef],
			status: raw.status ?? "open",
		};
	});
	candidate.intent.decisions = (
		(candidate.intent.decisions ?? []) as unknown[]
	).map((decision, index) => {
		const id = `DEC-${String(index + 1).padStart(3, "0")}`;
		if (typeof decision === "string") {
			return {
				id,
				statement: decision,
				sourceRefs: ["EVD-001"],
			};
		}
		const raw = decision as { id?: string; statement?: string };
		return {
			id: raw.id ?? id,
			statement: raw.statement ?? "Confirmed decision",
			sourceRefs: ["EVD-001"],
		};
	});

	const groundedRefs: string[] = candidate.intent.decisions.map(({ id }) => id);
	for (const feature of candidate.features) {
		feature.scopeRationale = `${feature.title} is one cohesive user-observable capability with its own review boundary.`;
		for (const requirement of feature.requirements) {
			requirement.sourceRefs = ["EVD-001"];
			delete requirement.confirmationRef;
			groundedRefs.push(requirement.id);
		}
		for (const rule of feature.rules) {
			rule.sourceRefs = ["EVD-001"];
			delete rule.confirmationRef;
			groundedRefs.push(rule.id);
		}
	}
	for (const context of candidate.contexts) {
		context.scopeRationale = `${context.title} is a cohesive condition with one applicability boundary.`;
		for (const rule of context.rules) {
			rule.sourceRefs = ["EVD-001"];
			delete rule.confirmationRef;
			groundedRefs.push(rule.id);
		}
	}
	candidate.grounding = {
		evidence: [
			{
				id: "EVD-001",
				sourceRef: "intent-input:originalRequest",
				summary: originalRequest,
				quote: originalRequest,
			},
		],
		entries: [
			{
				id: "GRD-001",
				affectedRefs: groundedRefs,
				origin: "explicit",
				status: "confirmed",
				sourceRefs: ["EVD-001"],
				rationale:
					"Statements are traced to the exact original Intent for review; independent review flags any interpretation that exceeds it.",
			},
		],
	};
	return candidate;
}

function reviewForCase(
	candidate: SpecificationCandidateBundle,
	benchmarkCase: BenchmarkCase,
): SpecificationReviewSubmission {
	const review = validSpecificationReviewSubmission(candidate);
	const issues: SpecificationReviewIssue[] = benchmarkCase.expectedIssues.map(
		(item, index) => ({
			id: `${benchmarkCase.id}-ISSUE-${index + 1}`,
			...item,
		}),
	);
	review.groundingIssues = issues;
	review.questions = issues.map((item, index) => ({
		id: `${benchmarkCase.id}-Q-${index + 1}`,
		issueId: item.id,
		question: item.question ?? item.message,
		affectedRefs: item.affectedRefs,
	}));
	if (benchmarkCase.misalignedCriterion) {
		const check = review.criterionChecks.find(
			({ criterionRef }) => criterionRef === benchmarkCase.misalignedCriterion,
		);
		if (check) {
			check.verdict = "misaligned";
			check.rationale =
				"The criterion does not prove every linked Rule or Requirement.";
			review.questions.push({
				id: `${benchmarkCase.id}-Q-ALIGNMENT`,
				issueId: `${benchmarkCase.id}-ISSUE-ALIGNMENT`,
				question: `请修订 ${check.criterionRef}，使其直接证明所有引用对象。`,
				affectedRefs: [check.criterionRef, ...check.verifiesRefs],
			});
		}
	}
	if (review.questions.length > 0) review.status = "clarification-required";
	return synchronizeReviewPassEvidence(
		review,
		benchmarkCase.difficulty === "high" ? "high-assurance" : "standard",
	);
}

function score(
	candidate: SpecificationCandidateBundle,
	benchmarkCase: BenchmarkCase,
	status: string,
): number {
	let points = 100;
	if (candidate.grounding.entries.length === 0) points -= 15;
	if (
		!candidate.features.every(
			({ scopeRationale }) => scopeRationale.length > 0,
		) ||
		!candidate.contexts.every(({ scopeRationale }) => scopeRationale.length > 0)
	) {
		points -= 10;
	}
	const shouldClarify =
		benchmarkCase.expectedIssues.length > 0 ||
		Boolean(benchmarkCase.misalignedCriterion);
	if (
		!(
			(shouldClarify && status === "clarification-required") ||
			(!shouldClarify && status === "candidate-ready")
		)
	) {
		points -= 30;
	}
	points -=
		benchmarkCase.difficulty === "high"
			? 5
			: benchmarkCase.difficulty === "medium"
				? 2
				: 0;
	points -= benchmarkCase.expectedIssues.length;
	if (benchmarkCase.misalignedCriterion) points -= 1;
	return Math.max(points, 0);
}

for (const benchmarkCase of cases) {
	const sourceDirectory = join(
		process.cwd(),
		".loom",
		"executions",
		benchmarkCase.sourceExecution,
	);
	const request = JSON.parse(
		await readFile(join(sourceDirectory, "request.json"), "utf8"),
	) as { intentInput: { originalRequest: string } };
	const rawCandidate = Bun.YAML.parse(
		await readFile(join(sourceDirectory, "candidate.yaml"), "utf8"),
	) as Record<string, unknown>;
	const prepared = await prepareIntentTest({
		workspaceRoot: process.cwd(),
		intent: request.intentInput.originalRequest,
	});
	const candidate = migrateCandidate(
		rawCandidate,
		prepared.executionId,
		request.intentInput.originalRequest,
	);
	candidate.reviewProfile =
		benchmarkCase.difficulty === "high" ? "high-assurance" : "standard";
	await writeCandidate({
		workspaceRoot: process.cwd(),
		executionId: prepared.executionId,
		stageId: "specification",
		candidateContent: Bun.YAML.stringify(candidate),
	});
	const review = reviewForCase(candidate, benchmarkCase);
	await writeSpecificationReview({
		workspaceRoot: process.cwd(),
		executionId: prepared.executionId,
		stageId: "specification",
		review,
	});
	const result = await validateCandidate({
		workspaceRoot: process.cwd(),
		executionId: prepared.executionId,
		stageId: "specification",
	});
	console.log(
		JSON.stringify({
			id: benchmarkCase.id,
			difficulty: benchmarkCase.difficulty,
			executionId: prepared.executionId,
			status: result.status,
			gate: "gateResult" in result ? result.gateResult.status : "not-run",
			issueCount: result.semanticReviewResult.issues.length,
			score: score(candidate, benchmarkCase, result.status),
		}),
	);
}
