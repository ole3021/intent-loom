const fs = require("node:fs");

const data = JSON.parse(fs.readFileSync(0, "utf8"));
const errors = [];

if (!data.solution_handoff_baseline?.solution_artifact_ref)
	errors.push("缺少 Solution Artifact 引用");
if (
	!Array.isArray(
		data.solution_handoff_baseline?.affected_solution_spec_revisions,
	) ||
	data.solution_handoff_baseline.affected_solution_spec_revisions.length === 0
) {
	errors.push("缺少精确 Solution Spec revisions");
}
if (!data.solution_handoff_baseline?.trace_slice_ref)
	errors.push("缺少 Solution Trace slice");
if (!data.code_baseline?.reference) errors.push("缺少 Code Baseline");
if (!data.code_result?.reference) errors.push("缺少 Code Result");
if (
	data.code_result?.derived_from_baseline_ref !== data.code_baseline?.reference
) {
	errors.push("Code Result 必须引用同一 Code Baseline");
}
for (const work of data.implementation_work || []) {
	if (
		!work.id ||
		!Array.isArray(work.solution_refs) ||
		work.solution_refs.length === 0
	)
		errors.push("每项实施工作必须有 ID 与 Solution 引用");
	if (
		work.status === "completed" &&
		(!Array.isArray(work.verification_refs) ||
			work.verification_refs.length === 0)
	) {
		errors.push(`${work.id || "实施工作"} 缺少验证引用`);
	}
}

console.log(JSON.stringify({ valid: errors.length === 0, errors }));
process.exitCode = errors.length ? 1 : 0;
