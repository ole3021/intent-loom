import { afterEach, describe, expect, test } from "bun:test";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { IntentTestError } from "../kernel/contracts/errors.ts";
import {
	parseArtifactDefinition,
	parseStageContractDefinition,
} from "../kernel/resolver/definitions.ts";
import {
	loadArtifactResource,
	loadGateContract,
	loadStageContractGraph,
} from "../kernel/resolver/resources.ts";

const temporaryWorkspaces: string[] = [];

async function fixtureWorkspace(): Promise<string> {
	const workspaceRoot = await mkdtemp(join(tmpdir(), "intent-loom-catalog-"));
	temporaryWorkspaces.push(workspaceRoot);
	await cp(join(process.cwd(), "catalog"), join(workspaceRoot, "catalog"), {
		recursive: true,
	});
	await cp(join(process.cwd(), "agents"), join(workspaceRoot, "agents"), {
		recursive: true,
	});
	await cp(join(process.cwd(), "skills"), join(workspaceRoot, "skills"), {
		recursive: true,
	});
	await cp(join(process.cwd(), "tools"), join(workspaceRoot, "tools"), {
		recursive: true,
	});
	return workspaceRoot;
}

afterEach(async () => {
	await Promise.all(
		temporaryWorkspaces
			.splice(0)
			.map((path) => rm(path, { recursive: true, force: true })),
	);
});

describe("artifact and stage contract resolution", () => {
	test("loads Specification multiplicity and all transitive artifacts", async () => {
		const graph = await loadStageContractGraph(
			process.cwd(),
			"stage/specification",
		);

		expect(graph.stage.path).toBe("catalog/stages/specification.yaml");
		expect(graph.stage.definition).toEqual({
			schemaVersion: "intent-loom.stage/v1alpha3",
			id: "specification",
			tools: [
				"get_stage_context",
				"read_candidate",
				"write_candidate",
				"read_specification_review",
				"write_specification_review",
				"validate_candidate",
				"record_clarification",
				"formalize_candidate",
			],
			input: [{ artifactRef: "artifact/intent-input", cardinality: "one" }],
			candidateOutput: [
				{
					artifactRef: "artifact/specification-candidate-bundle",
					cardinality: "one",
				},
			],
			formalOutput: [
				{ artifactRef: "artifact/intent", cardinality: "one" },
				{ artifactRef: "artifact/feature", cardinality: "zero-or-more" },
				{ artifactRef: "artifact/context", cardinality: "zero-or-more" },
			],
		});
		expect(
			graph.artifacts.map(({ ref, path, definition }) => ({
				ref,
				path,
				kind: definition.kind,
				idPrefix: definition.idPrefix,
			})),
		).toEqual([
			{
				ref: "artifact/intent-input",
				path: "catalog/artifacts/intent-input.yaml",
				kind: "IntentInput",
				idPrefix: undefined,
			},
			{
				ref: "artifact/specification-candidate-bundle",
				path: "catalog/artifacts/specification-candidate-bundle.yaml",
				kind: "SpecificationCandidateBundle",
				idPrefix: undefined,
			},
			{
				ref: "artifact/intent",
				path: "catalog/artifacts/intent.yaml",
				kind: "IntentArtifact",
				idPrefix: "INT-",
			},
			{
				ref: "artifact/feature",
				path: "catalog/artifacts/feature.yaml",
				kind: "FeatureArtifact",
				idPrefix: "FEA-",
			},
			{
				ref: "artifact/context",
				path: "catalog/artifacts/context.yaml",
				kind: "ContextArtifact",
				idPrefix: "CTX-",
			},
		]);
		const bundle = graph.artifacts.find(
			({ ref }) => ref === "artifact/specification-candidate-bundle",
		);
		expect(bundle?.definition.members).toEqual({
			intent: {
				artifactRef: "artifact/intent",
				cardinality: "one",
			},
			features: {
				artifactRef: "artifact/feature",
				cardinality: "zero-or-more",
				absenceReasonField: "featureAbsenceReason",
			},
			contexts: {
				artifactRef: "artifact/context",
				cardinality: "zero-or-more",
				absenceReasonField: "contextAbsenceReason",
			},
		});
	});

	test("loads Gate candidate resources from the Bundle", async () => {
		const { gate, candidateArtifact, memberArtifacts } = await loadGateContract(
			process.cwd(),
			"gate/specification",
		);

		expect(gate.definition.candidate).toEqual({
			artifactRef: "artifact/specification-candidate-bundle",
			kind: "SpecificationCandidateBundle",
		});
		expect("requiredArtifacts" in gate.definition.candidate).toBeFalse();
		expect(candidateArtifact.ref).toBe(
			"artifact/specification-candidate-bundle",
		);
		expect(
			Object.fromEntries(
				Object.entries(memberArtifacts).map(([key, artifact]) => [
					key,
					artifact.ref,
				]),
			),
		).toEqual({
			intent: "artifact/intent",
			features: "artifact/feature",
			contexts: "artifact/context",
		});
	});

	test("rejects invalid Bundle member keys, refs, and cardinality", () => {
		expect(() =>
			parseArtifactDefinition({
				schemaVersion: "intent-loom.artifact/v1alpha2",
				id: "invalid-bundle",
				kind: "InvalidBundle",
				members: {
					"not canonical": {
						artifactRef: "artifact/intent",
						cardinality: "one",
					},
				},
			}),
		).toThrow(
			new IntentTestError(
				"INVALID_DEFINITION",
				"artifact.members key not canonical must be a lower-camel identifier",
			),
		);

		expect(() =>
			parseArtifactDefinition({
				schemaVersion: "intent-loom.artifact/v1alpha2",
				id: "invalid-bundle",
				kind: "InvalidBundle",
				members: {
					intent: {
						artifactRef: "gate/specification",
						cardinality: "one",
					},
				},
			}),
		).toThrow(
			new IntentTestError(
				"INVALID_RESOURCE_REF",
				"artifact.members.intent.artifactRef must be an artifact resource reference",
			),
		);

		expect(() =>
			parseArtifactDefinition({
				schemaVersion: "intent-loom.artifact/v1alpha2",
				id: "invalid-bundle",
				kind: "InvalidBundle",
				members: {
					features: {
						artifactRef: "artifact/feature",
						cardinality: "many",
					},
				},
			}),
		).toThrow(
			new IntentTestError(
				"INVALID_DEFINITION",
				"artifact.members.features.cardinality must be one or zero-or-more",
			),
		);
	});

	test("rejects an unknown Artifact referenced only by a Bundle member", async () => {
		const workspaceRoot = await fixtureWorkspace();
		const bundlePath = join(
			workspaceRoot,
			"catalog",
			"artifacts",
			"specification-candidate-bundle.yaml",
		);
		const bundle = Bun.YAML.parse(await Bun.file(bundlePath).text()) as {
			members: Record<string, unknown>;
		};
		bundle.members.documents = {
			artifactRef: "artifact/missing",
			cardinality: "zero-or-more",
			absenceReasonField: "documentAbsenceReason",
		};
		await writeFile(bundlePath, Bun.YAML.stringify(bundle), "utf8");

		await expect(
			loadStageContractGraph(workspaceRoot, "stage/specification"),
		).rejects.toThrow(
			new IntentTestError(
				"RESOURCE_NOT_FOUND",
				"Resource not found: artifact/missing",
			),
		);
	});

	test("rejects an invalid Artifact ref in a Stage slot", () => {
		expect(() =>
			parseStageContractDefinition({
				schemaVersion: "intent-loom.stage/v1alpha3",
				id: "specification",
				tools: [
					"get_stage_context",
					"read_candidate",
					"write_candidate",
					"validate_candidate",
				],
				input: [{ artifactRef: "gate/specification", cardinality: "one" }],
				candidateOutput: [
					{
						artifactRef: "artifact/specification-candidate-bundle",
						cardinality: "one",
					},
				],
				formalOutput: [{ artifactRef: "artifact/intent", cardinality: "one" }],
			}),
		).toThrow(
			new IntentTestError(
				"INVALID_RESOURCE_REF",
				"stage.input[0].artifactRef must be an artifact resource reference",
			),
		);
	});

	test("rejects an ArtifactDefinition whose ID disagrees with its ref", async () => {
		const workspaceRoot = await fixtureWorkspace();
		await writeFile(
			join(workspaceRoot, "catalog", "artifacts", "context.yaml"),
			Bun.YAML.stringify({
				schemaVersion: "intent-loom.artifact/v1alpha2",
				id: "different-context",
				kind: "ContextArtifact",
				idPrefix: "CTX-",
			}),
			"utf8",
		);

		await expect(
			loadArtifactResource(workspaceRoot, "artifact/context"),
		).rejects.toThrow(
			new IntentTestError(
				"RESOURCE_IDENTITY_MISMATCH",
				"artifact/context does not match the resource content",
			),
		);
	});
});
