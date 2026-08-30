/// <reference path="./resource-modules.d.ts" />

import type { ResourceDocument, StageDeclaration } from "#kernel/api";
import clarificationRecorder from "./agents/implementation-clarification-recorder.md" with {
	type: "text",
};
import engineer from "./agents/implementation-engineer.md" with {
	type: "text",
};
import planner from "./agents/implementation-planner.md" with { type: "text" };
import publisher from "./agents/implementation-publisher.md" with {
	type: "text",
};
import reviewer from "./agents/implementation-reviewer.md" with {
	type: "text",
};
import verifier from "./agents/technical-verifier.md" with { type: "text" };
import contracts from "./contracts.schema.json";
import codeExecution from "./skills/code-change-execution/SKILL.md" with {
	type: "text",
};
import feedbackAuthoring from "./skills/implementation-feedback-authoring/SKILL.md" with {
	type: "text",
};
import handoffIntake from "./skills/implementation-handoff-intake/SKILL.md" with {
	type: "text",
};
import planning from "./skills/implementation-planning/SKILL.md" with {
	type: "text",
};
import publication from "./skills/implementation-publication/SKILL.md" with {
	type: "text",
};
import review from "./skills/implementation-review/SKILL.md" with {
	type: "text",
};
import technicalVerification from "./skills/technical-verification/SKILL.md" with {
	type: "text",
};
import stage from "./stage.json";
import artifactTemplate from "./templates/implementation-artifact.yaml" with {
	type: "text",
};
import feedbackTemplate from "./templates/implementation-feedback.yaml" with {
	type: "text",
};
import traceTemplate from "./templates/implementation-trace.json";

function resource(
	id: string,
	content: string,
	mediaType = "text/markdown",
): ResourceDocument {
	return { id, version: "1.0.0", mediaType, content };
}

export function implementationDefinitionBundle() {
	const resources = [
		resource("agent/implementation-planner", planner),
		resource("agent/implementation-engineer", engineer),
		resource("agent/technical-verifier", verifier),
		resource("agent/implementation-reviewer", reviewer),
		resource(
			"agent/implementation-clarification-recorder",
			clarificationRecorder,
		),
		resource("agent/implementation-publisher", publisher),
		resource("skill/implementation-handoff-intake", handoffIntake),
		resource("skill/implementation-planning", planning),
		resource("skill/code-change-execution", codeExecution),
		resource("skill/implementation-feedback-authoring", feedbackAuthoring),
		resource("skill/technical-verification", technicalVerification),
		resource("skill/implementation-review", review),
		resource("skill/implementation-publication", publication),
		resource(
			"template/implementation-artifact",
			artifactTemplate,
			"application/yaml",
		),
		resource(
			"template/implementation-feedback",
			feedbackTemplate,
			"application/yaml",
		),
	];
	return {
		stages: { "stage/implementation": stage as unknown as StageDeclaration },
		resources: {
			"schema/stage/implementation": {
				id: "schema/stage/implementation",
				version: "1.0.0",
				mediaType: "application/schema+json",
				content: contracts,
			},
			"template/implementation-trace": {
				id: "template/implementation-trace",
				version: "1.0.0",
				mediaType: "application/json",
				content: traceTemplate,
			},
			...Object.fromEntries(resources.map((item) => [item.id, item])),
		},
	};
}
