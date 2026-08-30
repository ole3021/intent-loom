/// <reference path="./resource-modules.d.ts" />

import type { ResourceDocument, StageDeclaration } from "#kernel/api";
import clarificationRecorder from "./agents/validation-clarification-recorder.md" with {
	type: "text",
};
import executor from "./agents/validation-executor.md" with { type: "text" };
import planner from "./agents/validation-planner.md" with { type: "text" };
import publisher from "./agents/validation-publisher.md" with { type: "text" };
import reviewer from "./agents/validation-reviewer.md" with { type: "text" };
import contracts from "./contracts.schema.json";
import acceptanceExecution from "./skills/acceptance-execution/SKILL.md" with {
	type: "text",
};
import evidenceReview from "./skills/validation-evidence-review/SKILL.md" with {
	type: "text",
};
import feedbackAuthoring from "./skills/validation-feedback-authoring/SKILL.md" with {
	type: "text",
};
import handoffIntake from "./skills/validation-handoff-intake/SKILL.md" with {
	type: "text",
};
import planning from "./skills/validation-planning/SKILL.md" with {
	type: "text",
};
import publication from "./skills/validation-publication/SKILL.md" with {
	type: "text",
};
import stage from "./stage.json";
import artifactTemplate from "./templates/validation-artifact.yaml" with {
	type: "text",
};
import feedbackTemplate from "./templates/validation-feedback.yaml" with {
	type: "text",
};
import traceTemplate from "./templates/validation-trace.json";

function resource(
	id: string,
	content: string,
	mediaType = "text/markdown",
): ResourceDocument {
	return { id, version: "1.0.0", mediaType, content };
}

export function validationDefinitionBundle() {
	const resources = [
		resource("agent/validation-planner", planner),
		resource("agent/validation-executor", executor),
		resource("agent/validation-reviewer", reviewer),
		resource("agent/validation-clarification-recorder", clarificationRecorder),
		resource("agent/validation-publisher", publisher),
		resource("skill/validation-handoff-intake", handoffIntake),
		resource("skill/validation-planning", planning),
		resource("skill/acceptance-execution", acceptanceExecution),
		resource("skill/validation-evidence-review", evidenceReview),
		resource("skill/validation-feedback-authoring", feedbackAuthoring),
		resource("skill/validation-publication", publication),
		resource(
			"template/validation-artifact",
			artifactTemplate,
			"application/yaml",
		),
		resource(
			"template/validation-feedback",
			feedbackTemplate,
			"application/yaml",
		),
	];
	return {
		stages: { "stage/validation": stage as unknown as StageDeclaration },
		resources: {
			"schema/stage/validation": {
				id: "schema/stage/validation",
				version: "1.0.0",
				mediaType: "application/schema+json",
				content: contracts,
			},
			"template/validation-trace": {
				id: "template/validation-trace",
				version: "1.0.0",
				mediaType: "application/json",
				content: traceTemplate,
			},
			...Object.fromEntries(resources.map((item) => [item.id, item])),
		},
	};
}
