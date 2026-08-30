const fs = require("node:fs");
const data = JSON.parse(fs.readFileSync(0, "utf8"));
const ids = new Set((data.xds || []).map((item) => item.id));
const errors = [];
for (const xd of data.xds || []) {
	for (const ref of xd.related_xd_ids || [])
		if (!ids.has(ref))
			errors.push(`${xd.id || "XD"} 引用不存在的 related_xd_id ${ref}`);
	if (
		!Array.isArray(xd.local_requirements) ||
		xd.local_requirements.length === 0
	)
		errors.push(`${xd.id || "XD"} 缺少 local_requirements`);
}
console.log(JSON.stringify({ valid: errors.length === 0, errors }));
process.exitCode = errors.length ? 1 : 0;
