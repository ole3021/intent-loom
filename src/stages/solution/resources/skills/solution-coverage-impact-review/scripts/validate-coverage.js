const fs = require("node:fs");
const data = JSON.parse(fs.readFileSync(0, "utf8"));
const errors = [];
for (const item of data.coverage || []) {
	if (!item.upstream_ref) errors.push("覆盖项缺少 upstream_ref");
	if (!item.status) errors.push(`${item.upstream_ref || "覆盖项"} 缺少 status`);
	if (item.status === "covered" && !(item.design_refs || []).length)
		errors.push(`${item.upstream_ref} 标为 covered 但没有 design_refs`);
	if (item.status === "unaffected" && !item.reason)
		errors.push(`${item.upstream_ref} 标为 unaffected 但没有 reason`);
}
console.log(JSON.stringify({ valid: errors.length === 0, errors }));
process.exitCode = errors.length ? 1 : 0;
