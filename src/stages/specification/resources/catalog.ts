/// <reference path="./resource-modules.d.ts" />

import type { ResourceDocument, StageDeclaration } from "#kernel/api";
import author from "./agents/specification-author.md" with { type: "text" };
import clarificationRecorder from "./agents/specification-clarification-recorder.md" with {
	type: "text",
};
import publisher from "./agents/specification-publisher.md" with {
	type: "text",
};
import reviewer from "./agents/specification-reviewer.md" with { type: "text" };
import contracts from "./contracts.schema.json";
import provenanceReview from "./skills/claim-provenance-alignment-review/SKILL.md" with {
	type: "text",
};
import xdAnalysis from "./skills/cross-domain-xd-analysis/SKILL.md" with {
	type: "text",
};
import domainDiscovery from "./skills/domain-lifecycle-discovery/SKILL.md" with {
	type: "text",
};
import intake from "./skills/intent-intake-guidance/SKILL.md" with {
	type: "text",
};
import outcomes from "./skills/outcome-criteria-design/SKILL.md" with {
	type: "text",
};
import artifactAuthoring from "./skills/specification-artifact-authoring/SKILL.md" with {
	type: "text",
};
import publication from "./skills/specification-publication/SKILL.md" with {
	type: "text",
};
import review from "./skills/specification-review/SKILL.md" with {
	type: "text",
};
import stage from "./stage.json";
import domainTemplate from "./templates/domain-spec.md" with { type: "text" };
import artifactTemplate from "./templates/specification-artifact.yaml" with {
	type: "text",
};
import traceTemplate from "./templates/trace.json";

function textResource(
	id: string,
	content: string,
	mediaType: string,
): ResourceDocument {
	return { id, version: "1.0.0", mediaType, content };
}

const textResources: Array<[string, string, string]> = [
	["agent/specification-author", author, "text/markdown"],
	["agent/specification-reviewer", reviewer, "text/markdown"],
	[
		"agent/specification-clarification-recorder",
		clarificationRecorder,
		"text/markdown",
	],
	["agent/specification-publisher", publisher, "text/markdown"],
	["skill/intent-intake-guidance", intake, "text/markdown"],
	["skill/domain-lifecycle-discovery", domainDiscovery, "text/markdown"],
	["skill/outcome-criteria-design", outcomes, "text/markdown"],
	[
		"skill/specification-artifact-authoring",
		artifactAuthoring,
		"text/markdown",
	],
	[
		"skill/claim-provenance-alignment-review",
		provenanceReview,
		"text/markdown",
	],
	["skill/cross-domain-xd-analysis", xdAnalysis, "text/markdown"],
	["skill/specification-review", review, "text/markdown"],
	["skill/specification-publication", publication, "text/markdown"],
	["template/specification-artifact", artifactTemplate, "application/yaml"],
	["template/specification-domain", domainTemplate, "text/markdown"],
];

export function specificationDefinitionBundle() {
	return {
		stages: { "stage/specification": stage as unknown as StageDeclaration },
		resources: {
			"schema/stage/specification": {
				id: "schema/stage/specification",
				version: "1.0.0",
				mediaType: "application/schema+json",
				content: contracts,
			},
			"template/specification-trace": {
				id: "template/specification-trace",
				version: "1.0.0",
				mediaType: "application/json",
				content: traceTemplate,
			},
			...Object.fromEntries(
				textResources.map(([id, content, mediaType]) => [
					id,
					textResource(id, content, mediaType),
				]),
			),
		},
	};
}
