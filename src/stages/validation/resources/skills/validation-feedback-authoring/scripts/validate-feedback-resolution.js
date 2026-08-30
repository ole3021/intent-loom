#!/usr/bin/env node

const fs = require("node:fs");
const nonEmpty = (value) =>
	typeof value === "string" && value.trim().length > 0;

let input;
try {
	input = JSON.parse(fs.readFileSync(0, "utf8"));
} catch (error) {
	console.error(
		JSON.stringify({
			valid: false,
			errors: [`输入必须是有效 JSON：${error.message}`],
		}),
	);
	process.exit(1);
}

const feedback = input.feedback || input;
const resolution = input.resolution || feedback.resolution || {};
const errors = [];
if (!["implementation", "solution"].includes(feedback.target_stage))
	errors.push("feedback.target_stage 必须为 implementation 或 solution");
if (!["open", "resolved", "retired"].includes(feedback.status))
	errors.push("feedback.status 无效");

if (feedback.status === "resolved") {
	if (!nonEmpty(resolution.resolved_at))
		errors.push("resolved 状态必须包含 resolution.resolved_at");
	if (feedback.target_stage === "implementation") {
		const handoff = resolution.resulting_implementation_handoff || {};
		if (
			!nonEmpty(handoff.implementation_artifact_ref) ||
			!nonEmpty(handoff.trace_slice_ref)
		) {
			errors.push(
				"Implementation Feedback 解决时必须引用新的 Implementation Artifact 与 Trace slice",
			);
		}
	}
	if (feedback.target_stage === "solution") {
		const handoff = resolution.resulting_solution_handoff || {};
		if (
			!nonEmpty(handoff.solution_artifact_ref) ||
			!nonEmpty(handoff.trace_slice_ref) ||
			!Array.isArray(handoff.affected_solution_spec_revisions) ||
			handoff.affected_solution_spec_revisions.length === 0
		) {
			errors.push(
				"Solution Feedback 解决时必须引用新的 Solution Artifact、受影响 Spec revisions 与 Trace slice",
			);
		}
	}
}
if (feedback.status === "retired" && !nonEmpty(resolution.retirement_reason))
	errors.push("retired 状态必须说明 retirement_reason");

const result = { valid: errors.length === 0, errors };
console.log(JSON.stringify(result));
process.exit(result.valid ? 0 : 1);
