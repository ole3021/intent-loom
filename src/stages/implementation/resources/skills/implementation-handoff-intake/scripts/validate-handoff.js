const fs = require("node:fs");

const data = JSON.parse(fs.readFileSync(0, "utf8"));
const errors = [];

if (!data.solution_artifact_ref) errors.push("缺少 solution_artifact_ref");
if (
	!Array.isArray(data.affected_solution_spec_revisions) ||
	data.affected_solution_spec_revisions.length === 0
) {
	errors.push("缺少精确 affected_solution_spec_revisions");
}
for (const item of data.affected_solution_spec_revisions || []) {
	if (
		!item?.spec_ref ||
		!Number.isInteger(item.revision) ||
		item.revision < 1
	) {
		errors.push("每个 Solution Spec 必须包含 spec_ref 与正整数 revision");
	}
}
if (!data.trace_slice_ref) errors.push("缺少 trace_slice_ref");
if (!data.code_baseline_ref) errors.push("缺少 code_baseline_ref");

console.log(JSON.stringify({ valid: errors.length === 0, errors }));
process.exitCode = errors.length ? 1 : 0;
