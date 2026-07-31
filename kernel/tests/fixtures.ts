import type { JsonObject } from "../core/types.ts";

export function validDraft(
	title = "受控功能",
	statement = "用户可以完成目标操作",
): JsonObject {
	return {
		intent: {
			id: "INT-001",
			objective: title,
		},
		features: [
			{
				id: "FEA-001",
				intentRef: "INT-001",
				title,
				requirements: [
					{
						id: "REQ-001",
						statement,
						sourceRefs: ["input-intent"],
					},
				],
				rules: [],
				acceptanceCriteria: [
					{
						id: "AC-001",
						statement: `当用户执行操作时，系统应满足：${statement}`,
						verifiesRequirements: ["REQ-001"],
					},
				],
			},
		],
		contexts: [],
		decisions: [],
		evidence: [],
	};
}

export function gateRejectedDraft(): JsonObject {
	const draft = validDraft("密码重置", "用户可以重置遗忘的密码");
	const feature = (draft.features as JsonObject[])[0] as JsonObject;
	feature.acceptanceCriteria = [];
	return draft;
}

export const sampleIntent = {
	originalRequest: "提供一个实现方式无关、可验证的用户功能。",
	references: [],
	attachments: [],
};
