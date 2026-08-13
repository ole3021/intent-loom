import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import {
	type FixedRunDefinition,
	type IdempotencyReceipt,
	type JsonValue,
	KernelError,
	type RunCommit,
	type RunProjection,
	type RunStore,
	sha256,
} from "#kernel/api";

async function readJson<T>(file: string): Promise<T> {
	try {
		return JSON.parse(await readFile(file, "utf8")) as T;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") {
			throw new KernelError("STORE_RECORD_NOT_FOUND", file);
		}
		throw error;
	}
}

async function syncDirectory(directory: string): Promise<void> {
	const handle = await open(directory, "r");
	try {
		await handle.sync();
	} finally {
		await handle.close();
	}
}

async function atomicWrite(file: string, content: string): Promise<void> {
	const directory = path.dirname(file);
	await mkdir(directory, { recursive: true });
	const temporary = path.join(
		directory,
		`.${path.basename(file)}.${crypto.randomUUID()}.tmp`,
	);
	const handle = await open(temporary, "wx", 0o600);
	try {
		await handle.writeFile(content, "utf8");
		await handle.sync();
	} finally {
		await handle.close();
	}
	await rename(temporary, file);
	await syncDirectory(directory);
}

async function atomicJson(file: string, value: unknown): Promise<void> {
	await atomicWrite(file, `${JSON.stringify(value, null, 2)}\n`);
}

function assertSegment(value: string, label: string): void {
	if (!/^[A-Za-z0-9._:@-]+$/.test(value) || value.includes("..")) {
		throw new KernelError("UNSAFE_STORE_KEY", `${label}: ${value}`);
	}
}

export class FileRunStore implements RunStore {
	private readonly queues = new Map<string, Promise<void>>();

	constructor(readonly root: string) {}

	async withLock<T>(scope: string, work: () => Promise<T>): Promise<T> {
		return this.exclusive("operations", sha256(scope), work);
	}

	async putDefinition(definition: FixedRunDefinition): Promise<void> {
		assertSegment(definition.digest, "definition digest");
		const file = path.join(
			this.root,
			"definitions",
			definition.digest,
			"definition.json",
		);
		try {
			const existing = await readJson<FixedRunDefinition>(file);
			if (existing.digest !== definition.digest) {
				throw new KernelError("DEFINITION_DIGEST_COLLISION", definition.digest);
			}
			return;
		} catch (error) {
			if (
				!(error instanceof KernelError) ||
				error.code !== "STORE_RECORD_NOT_FOUND"
			)
				throw error;
		}
		await atomicJson(file, definition);
	}

	async loadDefinition(digest: string): Promise<FixedRunDefinition> {
		assertSegment(digest, "definition digest");
		return readJson(
			path.join(this.root, "definitions", digest, "definition.json"),
		);
	}

	async createRun(commit: RunCommit): Promise<void> {
		assertSegment(commit.run.id, "run id");
		await this.exclusive("runs", commit.run.id, async () => {
			const file = this.runFile(commit.run.id);
			try {
				await readFile(file);
				throw new KernelError("RUN_ALREADY_EXISTS", commit.run.id);
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			}
			await this.writeCommit(commit);
		});
	}

	async loadRun(runId: string): Promise<RunProjection> {
		assertSegment(runId, "run id");
		return readJson(this.runFile(runId));
	}

	async commitRun(commit: RunCommit): Promise<void> {
		assertSegment(commit.run.id, "run id");
		await this.exclusive("runs", commit.run.id, async () => {
			const current = await this.loadRun(commit.run.id);
			if (
				commit.expectedRunVersion !== undefined &&
				current.runVersion !== commit.expectedRunVersion
			) {
				throw new KernelError(
					"STALE_RUN_VERSION",
					`Expected persisted version ${commit.expectedRunVersion}; current ${current.runVersion}.`,
				);
			}
			await this.writeCommit(commit);
		});
	}

	async getReceipt(
		scope: string,
		key: string,
	): Promise<IdempotencyReceipt | undefined> {
		try {
			return await readJson(this.receiptFile(scope, key));
		} catch (error) {
			if (
				error instanceof KernelError &&
				error.code === "STORE_RECORD_NOT_FOUND"
			)
				return undefined;
			throw error;
		}
	}

	async putReceipt(
		scope: string,
		key: string,
		receipt: IdempotencyReceipt,
	): Promise<void> {
		const file = this.receiptFile(scope, key);
		const existing = await this.getReceipt(scope, key);
		if (existing && existing.requestDigest !== receipt.requestDigest) {
			throw new KernelError("IDEMPOTENCY_KEY_REUSED", key);
		}
		if (!existing) await atomicJson(file, receipt);
	}

	async putObject(
		value: JsonValue | string,
		mediaType: string,
	): Promise<string> {
		const content = typeof value === "string" ? value : JSON.stringify(value);
		const digest = sha256(content);
		const file = path.join(
			this.root,
			"objects",
			"sha256",
			digest.slice(0, 2),
			digest,
		);
		try {
			await readFile(file);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			await atomicWrite(file, content);
			await atomicJson(`${file}.meta.json`, {
				digest,
				mediaType,
				size: Buffer.byteLength(content),
			});
		}
		return `sha256:${digest}`;
	}

	private runFile(runId: string): string {
		return path.join(this.root, "runs", runId, "projection.json");
	}

	private receiptFile(scope: string, key: string): string {
		return path.join(
			this.root,
			"receipts",
			sha256(scope),
			`${sha256(key)}.json`,
		);
	}

	private async writeCommit(commit: RunCommit): Promise<void> {
		const runRoot = path.join(this.root, "runs", commit.run.id);
		const workspaceRoot = path.join(runRoot, "workspace");
		for (const attempt of commit.attempts) {
			await atomicJson(
				path.join(
					runRoot,
					"attempts",
					`${String(attempt.sequence).padStart(8, "0")}.json`,
				),
				attempt,
			);
		}
		for (const event of commit.events) {
			await atomicJson(
				path.join(
					runRoot,
					"events",
					`${String(event.sequence).padStart(8, "0")}.json`,
				),
				event,
			);
		}
		if (commit.run.pending)
			await atomicJson(path.join(runRoot, "pending.json"), commit.run.pending);
		else await rm(path.join(runRoot, "pending.json"), { force: true });
		if (["completed", "failed", "cancelled"].includes(commit.run.status)) {
			await rm(workspaceRoot, { recursive: true, force: true });
			await atomicJson(path.join(runRoot, "result.json"), {
				schemaVersion: "kernel.result/v1",
				runId: commit.run.id,
				definitionDigest: commit.run.definitionDigest,
				status: commit.run.status,
				output: commit.run.workflowOutput,
				error: commit.run.error,
				finishedAt: commit.run.updatedAt,
			});
		} else {
			await rm(path.join(runRoot, "result.json"), { force: true });
			await atomicJson(
				path.join(workspaceRoot, "latest-step-results.json"),
				commit.run.latestStepResults,
			);
			if (commit.run.currentTransition) {
				await atomicJson(
					path.join(workspaceRoot, "current-transition.json"),
					commit.run.currentTransition,
				);
			} else {
				await rm(path.join(workspaceRoot, "current-transition.json"), {
					force: true,
				});
			}
		}
		await atomicJson(this.runFile(commit.run.id), commit.run);
	}

	private async exclusive<T>(
		category: "operations" | "runs",
		key: string,
		work: () => Promise<T>,
	): Promise<T> {
		const queueKey = `${category}:${key}`;
		const previous = this.queues.get(queueKey) ?? Promise.resolve();
		let release: () => void = () => {};
		const current = new Promise<void>((resolve) => {
			release = resolve;
		});
		const chain = previous.then(() => current);
		this.queues.set(queueKey, chain);
		await previous;
		let lock: string | undefined;
		try {
			lock = await this.acquireLock(category, key);
			return await work();
		} finally {
			if (lock) await rm(lock, { recursive: true, force: true });
			release();
			if (this.queues.get(queueKey) === chain) this.queues.delete(queueKey);
		}
	}

	private async acquireLock(
		category: "operations" | "runs",
		key: string,
	): Promise<string> {
		assertSegment(key, "lock key");
		const lockRoot = path.join(this.root, "locks", category);
		const lock = path.join(lockRoot, `${key}.lock`);
		await mkdir(lockRoot, { recursive: true });
		const deadline = Date.now() + 5_000;
		while (true) {
			try {
				await mkdir(lock);
				await atomicJson(path.join(lock, "owner.json"), {
					pid: process.pid,
					acquiredAt: new Date().toISOString(),
				});
				return lock;
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
				if (Date.now() >= deadline) {
					throw new KernelError("STORE_LOCK_TIMEOUT", `${category}:${key}`);
				}
				await new Promise((resolve) => setTimeout(resolve, 20));
			}
		}
	}
}
