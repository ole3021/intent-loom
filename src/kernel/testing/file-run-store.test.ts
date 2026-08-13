import { expect, test } from "bun:test";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { RunProjection } from "#kernel/api";
import { FileRunStore } from "#kernel/persistence";

function run(): RunProjection {
	const timestamp = new Date().toISOString();
	return {
		schemaVersion: "kernel.run/v1",
		id: "run-safe-001",
		runVersion: 1,
		definitionId: "definition",
		definitionDigest: "a".repeat(64),
		status: "waiting",
		stageIndex: 0,
		stageId: "stage",
		stepId: "step",
		transitionCount: 0,
		workflowInput: {},
		stageInputs: {},
		latestStepResults: {},
		stageOutputs: {},
		metadata: {},
		eventSequence: 0,
		attemptSequence: 0,
		createdAt: timestamp,
		updatedAt: timestamp,
	};
}

test("rejects stale commits and stores large values by digest", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "intent-loom-store-"));
	const store = new FileRunStore(root);
	const projection = run();
	await store.createRun({ run: projection, events: [], attempts: [] });
	expect(
		JSON.parse(
			await readFile(
				path.join(
					root,
					"runs",
					projection.id,
					"workspace",
					"latest-step-results.json",
				),
				"utf8",
			),
		),
	).toEqual({});
	projection.runVersion = 2;
	await expect(
		store.commitRun({
			run: projection,
			events: [],
			attempts: [],
			expectedRunVersion: 0,
		}),
	).rejects.toMatchObject({ code: "STALE_RUN_VERSION" });
	const objectRef = await store.putObject(
		{ value: "content" },
		"application/json",
	);
	expect(objectRef).toMatch(/^sha256:/);
	expect(
		await readdir(path.join(root, "objects", "sha256", objectRef.slice(7, 9))),
	).toHaveLength(2);
});
