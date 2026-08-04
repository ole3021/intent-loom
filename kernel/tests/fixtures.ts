import type { JsonObject } from "../core/types.ts";

export function validDraft(
	title = "受控功能",
	statement = "用户可以完成目标操作",
): JsonObject {
	return {
		schemaVersion: "intent-loom.specification-artifact/v1",
		artifactId: "SPA-001", createdAt: "2026-08-04T00:00:00Z",
		intentInputs: [{ id: "INI-001", summary: title, sourceRefs: ["SRC-intent-001"] }],
		metadata: { sources: [{ id: "SRC-intent-001", kind: "user-input", locator: "input-intent", description: "Test intent" }], decisions: [], assumptions: [], decisionChanges: [], assumptionChanges: [] },
		conceptChanges: [{ conceptId: "CON-goal", concept: { name: title, summary: title, sourceRefs: ["SRC-intent-001"] }, add: [{ item: { id: "ITEM-goal", kind: "requirement", title, statement, sourceRefs: ["SRC-intent-001"], decisionRefs: [], assumptionRefs: [], relations: [] }, impact: { intentInputRefs: ["INI-001"], sourceRefs: ["SRC-intent-001"], decisionRefs: [], assumptionRefs: [], impactedItemRefs: [] } }], modify: [], retire: [] }],
	};
}

export function gateRejectedDraft(): JsonObject {
	const draft = validDraft("密码重置", "用户可以重置遗忘的密码");
	delete draft.artifactId;
	return draft;
}

export const sampleIntent = {
	originalRequest: "提供一个实现方式无关、可验证的用户功能。",
	references: [],
	attachments: [],
};
