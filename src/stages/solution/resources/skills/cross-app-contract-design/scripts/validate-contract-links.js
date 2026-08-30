const fs = require("node:fs");
const data = JSON.parse(fs.readFileSync(0, "utf8"));
const errors = [];
for (const contract of data.contracts || []) {
	for (const field of ["provider", "consumer", "domain", "trigger"])
		if (!contract[field])
			errors.push(`${contract.id || "Contract"} 缺少 ${field}`);
	if (!contract.success || !contract.failure)
		errors.push(`${contract.id || "Contract"} 缺少成功或失败语义`);
}
console.log(JSON.stringify({ valid: errors.length === 0, errors }));
process.exitCode = errors.length ? 1 : 0;
