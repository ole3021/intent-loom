import { errorMessage, KernelError } from "../core/errors.ts";
import type {
	ArtifactDefinition,
	GateDefinition,
	GateResult,
	JsonObject,
	KernelRule,
} from "../core/types.ts";

export class GateRunner {
	readonly rules: ReadonlyMap<string, KernelRule>;

	constructor(rules: ReadonlyMap<string, KernelRule>) {
		this.rules = rules;
	}

	async evaluate(
		gate: GateDefinition,
		draft: JsonObject,
		artifact: ArtifactDefinition,
		sources: Record<string, JsonObject>,
	): Promise<GateResult> {
		const failedRules = [];
		for (const binding of gate.rules) {
			const rule = this.rules.get(binding.ruleRef);
			if (!rule) {
				throw new KernelError(
					"UNKNOWN_RULE",
					`Gate references unregistered Rule ${binding.ruleRef}`,
				);
			}
			try {
				const ruleResult = await rule.evaluate({
					draft,
					artifact,
					sources,
					config: binding.config,
				});
				if (
					ruleResult.ruleRef !== binding.ruleRef ||
					typeof ruleResult.verified !== "boolean" ||
					!Array.isArray(ruleResult.reasons) ||
					ruleResult.reasons.some((reason) => typeof reason !== "string")
				) {
					throw new KernelError(
						"INVALID_RULE_RESULT",
						`${binding.ruleRef} returned an invalid Rule Result`,
					);
				}
				if (!ruleResult.verified) failedRules.push(ruleResult);
			} catch (error) {
				if (error instanceof KernelError) throw error;
				throw new KernelError(
					"RULE_EXECUTION_FAILED",
					`${binding.ruleRef} failed: ${errorMessage(error)}`,
					{ cause: error },
				);
			}
		}
		return {
			verified: failedRules.length === 0,
			rules: failedRules,
		};
	}
}
