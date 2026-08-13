import { expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createIntentLoomRuntime } from "#composition";
import type { JsonValue } from "#kernel/api";
import type { SpecificationCandidate } from "#stages/specification";

function candidate(intent: string): SpecificationCandidate {
	return {
		schema_version: 1,
		artifact: {
			id: null,
			kind: "specification_artifact",
			status: "draft",
			published_at: null,
		},
		workflow: { step: "review" },
		run: { id: "SPEC-ART-RUN-001" },
		intent: {
			raw_input: intent,
			fragments: [{ id: "SPEC-ART-FRG-001", content: intent }],
		},
		clarifications: [],
		claims: [
			{
				id: "SPEC-ART-CLM-001",
				statement: "A draft remains local until the user confirms publication.",
				provenance: {
					fragment_ids: ["SPEC-ART-FRG-001"],
					clarification_ids: [],
				},
				related_domains: ["travel-publication"],
				related_current_sources: [],
				disposition: "create",
			},
		],
		domain_mutations: [
			{
				domain: "travel-publication",
				domain_spec_path: "intent/specification/domains/travel-publication.md",
				source_changes: [
					{
						operation: "create",
						source_type: "requirement",
						source_id: "SPEC-DOM-REQ-TRAVEL-PUBLICATION-001",
						claim_ids: ["SPEC-ART-CLM-001"],
						previous: null,
						resulting: {
							revision: 1,
							status: "active",
							artifact_id: null,
							retirement_reason: null,
							provenance: {
								fragment_ids: ["SPEC-ART-FRG-001"],
								clarification_ids: [],
							},
							content: {
								statement:
									"The draft remains local until publication is confirmed.",
								applicability: "Before confirmation",
								acceptance_facts: [
									"No formal publication exists before confirmation.",
								],
								failure_boundary: null,
							},
						},
					},
				],
			},
		],
		confirmation: null,
	};
}

test("runs host Agent work, State Wait confirmation, and formal Specification publication", async () => {
	const projectRoot = await mkdtemp(
		path.join(tmpdir(), "intent-loom-project-"),
	);
	const runtime = createIntentLoomRuntime({ projectRoot });
	const intent =
		"Turn a travel plan into a shareable booklet, but keep drafts local.";

	const [started, replayedStart] = await Promise.all([
		runtime.kernel.start(
			"workflow/specification",
			{ intent },
			"specification:start",
		),
		createIntentLoomRuntime({ projectRoot }).kernel.start(
			"workflow/specification",
			{ intent },
			"specification:start",
		),
	]);
	expect(replayedStart.id).toBe(started.id);
	expect(replayedStart.pending?.id).toBe(started.pending?.id);
	expect(started.status).toBe("waiting");
	expect(started.pending?.kind).toBe("executor");
	expect(started.stepId).toBe("analyze");
	const request =
		started.pending?.kind === "executor" ? started.pending.request : undefined;
	expect(JSON.stringify(request)).toContain("specification-artifact-authoring");

	const authored = candidate(intent);
	const review = await runtime.kernel.submit(
		started.id,
		started.pending?.id ?? "",
		{
			state: "candidate_ready",
			output: { candidate: authored as unknown as JsonValue },
		},
		started.runVersion,
		"specification:author",
	);
	expect(review.pending?.kind).toBe("executor");
	expect(review.stepId).toBe("review");

	const confirmation = await runtime.kernel.submit(
		review.id,
		review.pending?.id ?? "",
		{
			state: "approved",
			output: { candidate: authored as unknown as JsonValue, findings: [] },
		},
		review.runVersion,
		"specification:review",
	);
	expect(confirmation.pending?.kind).toBe("state");
	expect(
		confirmation.pending?.kind === "state"
			? confirmation.pending.state
			: undefined,
	).toBe("approved");

	const publicationPreparation = await runtime.kernel.submit(
		confirmation.id,
		confirmation.pending?.id ?? "",
		{ confirmed: true, confirmedBy: "product-owner" },
		confirmation.runVersion,
		"specification:confirmation",
	);
	expect(publicationPreparation.pending?.kind).toBe("executor");
	expect(publicationPreparation.stepId).toBe("prepare-publication");
	const workingResults = JSON.parse(
		await readFile(
			path.join(
				projectRoot,
				".intent-loom/store/v1/runs",
				publicationPreparation.id,
				"workspace/latest-step-results.json",
			),
			"utf8",
		),
	);
	expect(workingResults.specification["evaluate-confirmation"].state).toBe(
		"confirmed",
	);
	const persisted = await runtime.store.loadRun(publicationPreparation.id);
	const confirmedCandidate = persisted.latestStepResults.specification?.[
		"evaluate-confirmation"
	]?.output as { candidate: JsonValue };
	const restartedAtPublication = createIntentLoomRuntime({ projectRoot });
	const publicationResult = {
		state: "publication_candidate_validated",
		output: { candidate: confirmedCandidate.candidate },
	};
	const [completed, replayedCompletion] = await Promise.all([
		runtime.kernel.submit(
			publicationPreparation.id,
			publicationPreparation.pending?.id ?? "",
			publicationResult,
			publicationPreparation.runVersion,
			"specification:publication-preparation",
		),
		restartedAtPublication.kernel.submit(
			publicationPreparation.id,
			publicationPreparation.pending?.id ?? "",
			publicationResult,
			publicationPreparation.runVersion,
			"specification:publication-preparation",
		),
	]);
	expect(replayedCompletion).toEqual(completed);
	expect(completed.error).toBeUndefined();
	expect(completed.status).toBe("completed");
	const privateRunRoot = path.join(
		projectRoot,
		".intent-loom/store/v1/runs",
		completed.id,
	);
	const runResult = JSON.parse(
		await readFile(path.join(privateRunRoot, "result.json"), "utf8"),
	);
	expect(runResult.status).toBe("completed");
	expect(runResult.output).toEqual(completed.workflowOutput);
	await expect(
		readFile(path.join(privateRunRoot, "workspace/latest-step-results.json")),
	).rejects.toMatchObject({ code: "ENOENT" });
	const output = completed.workflowOutput as {
		result: { artifactPath: string };
	};
	expect(output.result.artifactPath).toMatch(
		/^intent\/specification\/artifacts\/SPEC-ART-/,
	);

	const artifact = JSON.parse(
		await readFile(path.join(projectRoot, output.result.artifactPath), "utf8"),
	);
	expect(artifact.artifact.status).toBe("published");
	expect(artifact.workflow).toBeUndefined();
	expect(
		await readFile(
			path.join(
				projectRoot,
				"intent/specification/domains/travel-publication.md",
			),
			"utf8",
		),
	).toContain("SPEC-DOM-REQ-TRAVEL-PUBLICATION-001");

	const restarted = createIntentLoomRuntime({ projectRoot });
	expect((await restarted.kernel.get(completed.id)).status).toBe("completed");
	const fixed = JSON.parse(
		await readFile(
			path.join(
				projectRoot,
				".intent-loom/store/v1/definitions",
				completed.definitionDigest,
				"definition.json",
			),
			"utf8",
		),
	);
	expect(
		fixed.resources.some(
			(resource: { id: string }) =>
				resource.id === "agent/specification-author",
		),
	).toBe(true);
	expect(
		fixed.resources.some(
			(resource: { id: string }) =>
				resource.id === "agent/specification-publisher",
		),
	).toBe(true);
	expect(
		fixed.resources.some(
			(resource: { id: string }) =>
				resource.id === "template/specification-artifact",
		),
	).toBe(true);
});
