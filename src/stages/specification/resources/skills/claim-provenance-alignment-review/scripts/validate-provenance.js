const fs = require("node:fs");
const data = JSON.parse(fs.readFileSync(0, "utf8"));
const sources = new Set((data.sources || []).map((item) => item.id));
const errors = [];
for (const claim of data.claims || []) {
	if (!claim.id) errors.push("claim 缺少 id");
	if (!Array.isArray(claim.provenance) || claim.provenance.length === 0)
		errors.push(`${claim.id || "claim"} 缺少 provenance`);
	for (const ref of claim.provenance || [])
		if (!sources.has(ref))
			errors.push(`${claim.id || "claim"} 引用不存在来源 ${ref}`);
}
console.log(JSON.stringify({ valid: errors.length === 0, errors }));
process.exitCode = errors.length ? 1 : 0;
