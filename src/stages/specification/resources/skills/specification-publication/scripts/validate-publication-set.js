const fs = require("node:fs");
const data = JSON.parse(fs.readFileSync(0, "utf8"));
const errors = [];
for (const item of data.items || []) {
	if (!item.id || item.revision == null || !item.status)
		errors.push("发布项必须包含 id、revision 与 status");
	if (item.artifact_ref && item.trace_ref && item.spec_ref) continue;
	errors.push(`${item.id || "发布项"} 缺少 Artifact、Spec 或 Trace 引用`);
}
console.log(JSON.stringify({ valid: errors.length === 0, errors }));
process.exitCode = errors.length ? 1 : 0;
