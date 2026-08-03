import { describe, expect, test } from "bun:test";
import {
	CONFIRMATION_SCHEMA_VERSION,
	confirmationsFromResponse,
	contractIssues,
	INTERACTION_REQUEST_SCHEMA_VERSION,
	INTERACTION_RESPONSE_SCHEMA_VERSION,
	interactionRequestJsonSchema,
	parseInteractionRequest,
	parseInteractionResponse,
} from "../contracts/interaction.ts";

describe("Interaction protocol contracts", () => {
	test("publishes the exact versioned selectable-option shape", () => {
		expect(interactionRequestJsonSchema).toMatchObject({
			$schema: "https://json-schema.org/draft/2020-12/schema",
			properties: {
				schemaVersion: {
					const: INTERACTION_REQUEST_SCHEMA_VERSION,
				},
			},
			required: ["schemaVersion", "id", "questions"],
			additionalProperties: false,
		});

		const parsed = parseInteractionRequest({
			schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
			id: "clarify-scope",
			questions: [
				{
					id: "scope",
					prompt: "请选择范围",
					kind: "single-select",
					options: [
						{ label: "最小范围", value: "minimal" },
						{ label: "完整范围", value: "complete" },
					],
					required: true,
				},
			],
		});

		const question = parsed.questions[0];
		expect(question?.kind).toBe("single-select");
		expect(
			question && "options" in question ? question.options : undefined,
		).toEqual([
			{ label: "最小范围", value: "minimal" },
			{ label: "完整范围", value: "complete" },
		]);
	});

	test("returns actionable paths for the three previously guessed option shapes", () => {
		const failures = [
			{
				questions: [
					{
						id: "scope",
						prompt: "请选择范围",
						kind: "single-select",
						choices: ["最小范围"],
					},
				],
				expectedPath: "questions.0.options",
			},
			{
				questions: [
					{
						id: "scope",
						prompt: "请选择范围",
						kind: "single-select",
						options: ["最小范围"],
					},
				],
				expectedPath: "questions.0.options.0",
			},
			{
				questions: [
					{
						id: "scope",
						prompt: "请选择范围",
						kind: "single-select",
						options: [{ id: "minimal", label: "最小范围" }],
					},
				],
				expectedPath: "questions.0.options.0.value",
			},
		];

		for (const failure of failures) {
			try {
				parseInteractionRequest({
					schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
					id: "clarify-scope",
					questions: failure.questions,
				});
				throw new Error("Expected contract validation to fail");
			} catch (error) {
				expect(contractIssues(error).map(({ path }) => path)).toContain(
					failure.expectedPath,
				);
			}
		}
	});

	test("normalizes legacy envelopes and materializes stable confirmation sources", () => {
		const request = parseInteractionRequest({
			id: "clarify-scope",
			questions: [
				{
					id: "scope",
					prompt: "请选择范围",
					kind: "single-select",
					options: [{ label: "最小范围", value: "minimal" }],
					required: true,
				},
				{
					id: "notes",
					prompt: "还有补充说明吗？",
					kind: "text",
				},
			],
		});
		const response = parseInteractionResponse({
			requestId: "clarify-scope",
			answers: { scope: "minimal" },
		});
		const question = request.questions[0];
		if (!question) throw new Error("Expected one parsed question");
		const confirmations = confirmationsFromResponse(
			request,
			response,
			"2026-07-31T00:00:00.000Z",
		);

		expect(request.schemaVersion).toBe(INTERACTION_REQUEST_SCHEMA_VERSION);
		expect(response.schemaVersion).toBe(INTERACTION_RESPONSE_SCHEMA_VERSION);
		expect(confirmations).toEqual({
			"confirmation/clarify-scope/scope": {
				schemaVersion: CONFIRMATION_SCHEMA_VERSION,
				ref: "confirmation/clarify-scope/scope",
				requestId: "clarify-scope",
				questionId: "scope",
				question,
				answer: "minimal",
				confirmedAt: "2026-07-31T00:00:00.000Z",
			},
		});
		expect(confirmations).not.toHaveProperty(
			"confirmation/clarify-scope/notes",
		);
	});
});
