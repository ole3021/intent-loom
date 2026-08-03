import * as z from "zod/v4";

export const INTERACTION_REQUEST_SCHEMA_VERSION =
	"intent-loom.interaction-request/v1" as const;
export const INTERACTION_RESPONSE_SCHEMA_VERSION =
	"intent-loom.interaction-response/v1" as const;
export const CONFIRMATION_SCHEMA_VERSION =
	"intent-loom.confirmation/v1" as const;

const nonEmptyText = z.string().trim().min(1);

export const interactionOptionSchema = z
	.object({
		label: nonEmptyText,
		value: nonEmptyText,
	})
	.strict();

const questionBase = {
	id: nonEmptyText,
	prompt: nonEmptyText,
	required: z.boolean().optional(),
};

export const interactionQuestionSchema = z.discriminatedUnion("kind", [
	z
		.object({
			...questionBase,
			kind: z.literal("text"),
		})
		.strict(),
	z
		.object({
			...questionBase,
			kind: z.literal("confirm"),
		})
		.strict(),
	z
		.object({
			...questionBase,
			kind: z.literal("single-select"),
			options: z.array(interactionOptionSchema).min(1),
		})
		.strict(),
	z
		.object({
			...questionBase,
			kind: z.literal("multi-select"),
			options: z.array(interactionOptionSchema).min(1),
		})
		.strict(),
]);

export const interactionRequestSchema = z
	.object({
		schemaVersion: z.literal(INTERACTION_REQUEST_SCHEMA_VERSION),
		id: nonEmptyText,
		title: nonEmptyText.optional(),
		questions: z.array(interactionQuestionSchema).min(1),
	})
	.strict()
	.superRefine((request, context) => {
		const questionIds = new Set<string>();
		for (const [questionIndex, question] of request.questions.entries()) {
			if (questionIds.has(question.id)) {
				context.addIssue({
					code: "custom",
					message: `duplicate question id ${question.id}`,
					path: ["questions", questionIndex, "id"],
				});
			}
			questionIds.add(question.id);
			if (!("options" in question)) continue;
			const optionValues = new Set<string>();
			for (const [optionIndex, option] of question.options.entries()) {
				if (optionValues.has(option.value)) {
					context.addIssue({
						code: "custom",
						message: `duplicate option value ${option.value}`,
						path: ["questions", questionIndex, "options", optionIndex, "value"],
					});
				}
				optionValues.add(option.value);
			}
		}
	});

export const interactionResponseSchema = z
	.object({
		schemaVersion: z.literal(INTERACTION_RESPONSE_SCHEMA_VERSION),
		requestId: nonEmptyText,
		answers: z.record(z.string().min(1), z.unknown()),
	})
	.strict();

export type InteractionOption = z.infer<typeof interactionOptionSchema>;
export type InteractionQuestion = z.infer<typeof interactionQuestionSchema>;
export type InteractionRequest = z.infer<typeof interactionRequestSchema>;
export type InteractionResponse = z.infer<typeof interactionResponseSchema>;

export interface ConfirmationRecord {
	schemaVersion: typeof CONFIRMATION_SCHEMA_VERSION;
	ref: string;
	requestId: string;
	questionId: string;
	question: InteractionQuestion;
	answer: unknown;
	confirmedAt: string;
}

export interface ContractIssue {
	path: string;
	code: string;
	message: string;
}

export const interactionRequestJsonSchema = z.toJSONSchema(
	interactionRequestSchema,
	{ target: "draft-2020-12" },
) as Record<string, unknown>;

export const interactionResponseJsonSchema = z.toJSONSchema(
	interactionResponseSchema,
	{ target: "draft-2020-12" },
) as Record<string, unknown>;

export const interactionRequestExample: InteractionRequest = {
	schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
	id: "clarify-scope",
	title: "Clarify scope",
	questions: [
		{
			id: "scope",
			prompt: "Which scope should this run use?",
			kind: "single-select",
			options: [
				{ label: "Minimal scope", value: "minimal" },
				{ label: "Complete scope", value: "complete" },
			],
			required: true,
		},
	],
};

export const interactionResponseExample: InteractionResponse = {
	schemaVersion: INTERACTION_RESPONSE_SCHEMA_VERSION,
	requestId: "clarify-scope",
	answers: { scope: "minimal" },
};

function legacyRequest(value: unknown): unknown {
	if (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		!("schemaVersion" in value)
	) {
		return {
			...value,
			schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
		};
	}
	return value;
}

function legacyResponse(value: unknown): unknown {
	if (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		!("schemaVersion" in value)
	) {
		return {
			...value,
			schemaVersion: INTERACTION_RESPONSE_SCHEMA_VERSION,
		};
	}
	return value;
}

export function parseInteractionRequest(value: unknown): InteractionRequest {
	return interactionRequestSchema.parse(legacyRequest(value));
}

export function parseInteractionResponse(value: unknown): InteractionResponse {
	return interactionResponseSchema.parse(legacyResponse(value));
}

export function contractIssues(error: unknown): ContractIssue[] {
	if (!(error instanceof z.ZodError)) return [];
	return error.issues.map((issue) => ({
		path: issue.path.length > 0 ? issue.path.join(".") : "$",
		code: issue.code,
		message: issue.message,
	}));
}

export function confirmationRef(requestId: string, questionId: string): string {
	return `confirmation/${encodeURIComponent(requestId)}/${encodeURIComponent(questionId)}`;
}

export function confirmationsFromResponse(
	request: InteractionRequest,
	response: InteractionResponse,
	confirmedAt: string,
): Record<string, ConfirmationRecord> {
	return Object.fromEntries(
		request.questions
			.filter((question) => Object.hasOwn(response.answers, question.id))
			.map((question) => {
				const ref = confirmationRef(request.id, question.id);
				return [
					ref,
					{
						schemaVersion: CONFIRMATION_SCHEMA_VERSION,
						ref,
						requestId: request.id,
						questionId: question.id,
						question: structuredClone(question),
						answer: structuredClone(response.answers[question.id]),
						confirmedAt,
					},
				];
			}),
	);
}
