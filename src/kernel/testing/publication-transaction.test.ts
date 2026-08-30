import { expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FilePublicationTransaction } from "#kernel/persistence";

test("publishes a durable immutable set idempotently and protects preconditions", async () => {
	const projectRoot = await mkdtemp(
		path.join(tmpdir(), "intent-loom-publication-"),
	);
	const transaction = new FilePublicationTransaction(
		projectRoot,
		path.join(projectRoot, ".intent-loom", "cache", "v1"),
	);
	const artifactFile = {
		target: "intent/test/artifacts/ART-001.yaml",
		content: "artifact\n",
		immutable: true,
		expectedCurrentDigest: null,
	};
	const request = {
		stageScope: "test",
		idempotencyKey: "publish-once",
		files: [artifactFile],
	};
	const first = await transaction.commit(request);
	expect(await transaction.getCommitted("test", "publish-once")).toEqual(first);
	const replay = await transaction.commit(request);
	expect(replay).toEqual(first);
	expect(
		await readFile(path.join(projectRoot, artifactFile.target), "utf8"),
	).toBe("artifact\n");
	await expect(
		transaction.commit({
			...request,
			idempotencyKey: "different-publication",
			files: [{ ...artifactFile, content: "changed\n" }],
		}),
	).rejects.toMatchObject({ code: "IMMUTABLE_PUBLICATION_TARGET_EXISTS" });
});
