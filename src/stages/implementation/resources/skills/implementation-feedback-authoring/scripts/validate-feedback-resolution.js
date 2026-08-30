const fs = require("node:fs");

const data = JSON.parse(fs.readFileSync(0, "utf8"));
const feedback = data.feedback || data;
const resolution = data.resolution || {};
const errors = [];

if (feedback.status === "resolved") {
	const handoff = resolution.resulting_solution_handoff || {};
	if (!resolution.resulting_solution_artifact_ref)
		errors.push("resolved Feedback 缺少 resulting_solution_artifact_ref");
	if (
		handoff.solution_artifact_ref !== resolution.resulting_solution_artifact_ref
	) {
		errors.push(
			"resulting_solution_handoff 必须引用同一 resulting_solution_artifact_ref",
		);
	}
	if (
		!Array.isArray(handoff.affected_solution_spec_revisions) ||
		handoff.affected_solution_spec_revisions.length === 0
	) {
		errors.push("resolved Feedback 缺少精确 Solution Spec revisions");
	}
	if (!handoff.trace_slice_ref)
		errors.push("resolved Feedback 缺少 Trace slice");
	if (!resolution.resolved_at)
		errors.push("resolved Feedback 缺少 resolved_at");
}
if (feedback.status === "retired" && !resolution.retirement_reason) {
	errors.push("retired Feedback 缺少 retirement_reason");
}

console.log(JSON.stringify({ valid: errors.length === 0, errors }));
process.exitCode = errors.length ? 1 : 0;
