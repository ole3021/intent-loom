/// <reference path="./resource-modules.d.ts" />

import type { ResourceDocument, StageDeclaration } from "#kernel/api";
import clarificationRecorder from "./agents/solution-clarification-recorder.md" with {
	type: "text",
};
import detailDesigner from "./agents/solution-detail-designer.md" with {
	type: "text",
};
import publisher from "./agents/solution-publisher.md" with { type: "text" };
import reviewer from "./agents/solution-reviewer.md" with { type: "text" };
import structureArchitect from "./agents/solution-structure-architect.md" with {
	type: "text",
};
import contracts from "./contracts.schema.json";
import detailDesign from "./skills/app-domain-detail-design/SKILL.md" with {
	type: "text",
};
import structureDesign from "./skills/app-domain-structure-design/SKILL.md" with {
	type: "text",
};
import contractDesign from "./skills/cross-app-contract-design/SKILL.md" with {
	type: "text",
};
import workDesign from "./skills/implementation-work-design/SKILL.md" with {
	type: "text",
};
import coverageReview from "./skills/solution-coverage-impact-review/SKILL.md" with {
	type: "text",
};
import designReview from "./skills/solution-design-review/SKILL.md" with {
	type: "text",
};
import handoffIntake from "./skills/solution-handoff-intake/SKILL.md" with {
	type: "text",
};
import publication from "./skills/solution-publication/SKILL.md" with {
	type: "text",
};
import stage from "./stage.json";
import appDomainTemplate from "./templates/app-domain-solution-spec.md" with {
	type: "text",
};
import appTemplate from "./templates/app-solution-spec.md" with {
	type: "text",
};
import designDebtTemplate from "./templates/design-debt-register.yaml" with {
	type: "text",
};
import artifactTemplate from "./templates/solution-artifact.yaml" with {
	type: "text",
};
import landscapeTemplate from "./templates/solution-landscape.md" with {
	type: "text",
};
import traceTemplate from "./templates/solution-trace.json";

function resource(
	id: string,
	content: string,
	mediaType = "text/markdown",
): ResourceDocument {
	return { id, version: "1.0.0", mediaType, content };
}

export function solutionDefinitionBundle() {
	const textResources = [
		resource("agent/solution-structure-architect", structureArchitect),
		resource("agent/solution-detail-designer", detailDesigner),
		resource("agent/solution-reviewer", reviewer),
		resource("agent/solution-clarification-recorder", clarificationRecorder),
		resource("agent/solution-publisher", publisher),
		resource("skill/solution-handoff-intake", handoffIntake),
		resource("skill/app-domain-structure-design", structureDesign),
		resource("skill/app-domain-detail-design", detailDesign),
		resource("skill/cross-app-contract-design", contractDesign),
		resource("skill/implementation-work-design", workDesign),
		resource("skill/solution-coverage-impact-review", coverageReview),
		resource("skill/solution-design-review", designReview),
		resource("skill/solution-publication", publication),
		resource(
			"template/solution-artifact",
			artifactTemplate,
			"application/yaml",
		),
		resource("template/solution-landscape", landscapeTemplate),
		resource("template/app-solution-spec", appTemplate),
		resource("template/app-domain-solution-spec", appDomainTemplate),
		resource(
			"template/design-debt-register",
			designDebtTemplate,
			"application/yaml",
		),
	];
	return {
		stages: { "stage/solution": stage as unknown as StageDeclaration },
		resources: {
			"schema/stage/solution": {
				id: "schema/stage/solution",
				version: "1.0.0",
				mediaType: "application/schema+json",
				content: contracts,
			},
			"template/solution-trace": {
				id: "template/solution-trace",
				version: "1.0.0",
				mediaType: "application/json",
				content: traceTemplate,
			},
			...Object.fromEntries(textResources.map((item) => [item.id, item])),
		},
	};
}
