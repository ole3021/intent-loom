#!/usr/bin/env node

const fs = require("node:fs");

function nonEmpty(value) {
	return typeof value === "string" && value.trim().length > 0;
}

function readInput() {
	try {
		return JSON.parse(fs.readFileSync(0, "utf8"));
	} catch (error) {
		console.error(
			JSON.stringify({
				valid: false,
				errors: [`输入必须是有效 JSON：${error.message}`],
			}),
		);
		process.exit(1);
	}
}

const input = readInput();
const errors = [];
for (const field of [
	"implementation_artifact_ref",
	"implementation_trace_slice_ref",
	"code_result_ref",
]) {
	if (!nonEmpty(input[field])) errors.push(`缺少 ${field}`);
}

const basis = input.validation_basis || {};
if (
	!Array.isArray(basis.acceptance_refs) ||
	basis.acceptance_refs.length === 0 ||
	!basis.acceptance_refs.every(nonEmpty)
) {
	errors.push("validation_basis.acceptance_refs 必须包含至少一个可解析引用");
}
if (!Array.isArray(basis.conditions) || basis.conditions.length === 0) {
	errors.push("validation_basis.conditions 必须包含至少一个待观察条件");
} else {
	basis.conditions.forEach((condition, index) => {
		if (
			!condition ||
			!nonEmpty(condition.implementation_work_ref) ||
			!nonEmpty(condition.expected_outcome)
		) {
			errors.push(
				`validation_basis.conditions[${index}] 必须包含 implementation_work_ref 与 expected_outcome`,
			);
		}
	});
}

const result = { valid: errors.length === 0, errors };
console.log(JSON.stringify(result));
process.exit(result.valid ? 0 : 1);
