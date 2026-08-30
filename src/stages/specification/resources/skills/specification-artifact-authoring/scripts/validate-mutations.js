const fs = require("node:fs");
const data = JSON.parse(fs.readFileSync(0, "utf8"));
const errors = [];
const seen = new Set();
for (const mutation of data.mutations || []) {
	const key = mutation.source_ref;
	if (!key) errors.push("mutation 缺少 source_ref");
	else if (seen.has(key)) errors.push(`${key} 在同一候选中重复 mutation`);
	else seen.add(key);
	if (mutation.operation === "create" && mutation.previous != null)
		errors.push(`${key} create 的 previous 必须为空`);
	if (
		["revise", "retire"].includes(mutation.operation) &&
		(!mutation.previous || !mutation.resulting)
	)
		errors.push(`${key} ${mutation.operation} 必须包含 previous 与 resulting`);
}
console.log(JSON.stringify({ valid: errors.length === 0, errors }));
process.exitCode = errors.length ? 1 : 0;
