#!/usr/bin/env node

const fs = require("node:fs");
const nonEmpty = (value) =>
	typeof value === "string" && value.trim().length > 0;

let artifact;
try {
	artifact = JSON.parse(fs.readFileSync(0, "utf8"));
} catch (error) {
	console.error(
		JSON.stringify({
			valid: false,
			errors: [`输入必须是有效 JSON：${error.message}`],
		}),
	);
	process.exit(1);
}

const errors = [];
const baseline = artifact.implementation_handoff_baseline || {};
for (const field of [
	"implementation_artifact_ref",
	"trace_slice_ref",
	"code_result_ref",
]) {
	if (!nonEmpty(baseline[field]))
		errors.push(`implementation_handoff_baseline.${field} 缺失`);
}
const basis = artifact.validation_basis || {};
if (
	!Array.isArray(basis.acceptance_refs) ||
	basis.acceptance_refs.length === 0 ||
	!basis.acceptance_refs.every(nonEmpty)
)
	errors.push("validation_basis.acceptance_refs 缺失");
if (!Array.isArray(basis.conditions) || basis.conditions.length === 0)
	errors.push("validation_basis.conditions 缺失");
if (!nonEmpty(artifact.validation_environment?.reference))
	errors.push("validation_environment.reference 缺失");
if (!nonEmpty(artifact.confirmation?.content_digest))
	errors.push("confirmation.content_digest 缺失");

if (
	!Array.isArray(artifact.validation_results) ||
	artifact.validation_results.length === 0
) {
	errors.push("validation_results 必须至少包含一个通过结果");
} else {
	artifact.validation_results.forEach((result, index) => {
		if (result?.status !== "passed")
			errors.push(`validation_results[${index}] 必须为 passed`);
		if (
			!nonEmpty(result?.id) ||
			!nonEmpty(result?.method) ||
			!nonEmpty(result?.observed_outcome)
		) {
			errors.push(
				`validation_results[${index}] 缺少 id、method 或 observed_outcome`,
			);
		}
		if (
			!Array.isArray(result?.basis_refs) ||
			result.basis_refs.length === 0 ||
			!result.basis_refs.every(nonEmpty)
		) {
			errors.push(`validation_results[${index}].basis_refs 缺失`);
		}
		if (
			!Array.isArray(result?.evidence_refs) ||
			result.evidence_refs.length === 0 ||
			!result.evidence_refs.every(nonEmpty)
		) {
			errors.push(`validation_results[${index}].evidence_refs 缺失`);
		}
	});
}

const result = { valid: errors.length === 0, errors };
console.log(JSON.stringify(result));
process.exit(result.valid ? 0 : 1);
