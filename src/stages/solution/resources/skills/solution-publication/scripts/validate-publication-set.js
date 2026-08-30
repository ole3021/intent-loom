const fs = require("node:fs");
const data = JSON.parse(fs.readFileSync(0, "utf8"));
const errors = [];
for (const change of data.changes || []) {
	if (!change.spec_ref || !change.operation)
		errors.push("变更必须包含 spec_ref 与 operation");
	if (
		["revise", "retire"].includes(change.operation) &&
		(!change.previous || !change.resulting)
	)
		errors.push(`${change.spec_ref || "变更"} 缺少前后快照`);
}
if (!data.artifact_ref || !data.trace_ref)
	errors.push("发布集合必须包含 artifact_ref 与 trace_ref");
console.log(JSON.stringify({ valid: errors.length === 0, errors }));
process.exitCode = errors.length ? 1 : 0;
