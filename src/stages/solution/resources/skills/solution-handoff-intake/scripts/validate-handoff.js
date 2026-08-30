const fs = require("node:fs");
const data = JSON.parse(fs.readFileSync(0, "utf8"));
const errors = [];
if (!data.artifact_ref) errors.push("缺少 artifact_ref");
if (!Array.isArray(data.spec_refs) || data.spec_refs.length === 0)
	errors.push("缺少精确 spec_refs");
for (const ref of data.spec_refs || [])
	if (!/@\d+$/.test(ref)) errors.push(`${ref} 必须带 revision`);
if (!data.trace_ref) errors.push("缺少 trace_ref");
console.log(JSON.stringify({ valid: errors.length === 0, errors }));
process.exitCode = errors.length ? 1 : 0;
