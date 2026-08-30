import {
	mkdir,
	open,
	readdir,
	readFile,
	rename,
	rm,
	stat,
} from "node:fs/promises";
import path from "node:path";
import {
	KernelError,
	type PublicationRequest,
	type PublicationResult,
	type PublicationTransaction,
	sha256,
} from "#kernel/api";

interface PlanFile {
	target: string;
	staged: string;
	digest: string;
	expectedCurrentDigest?: string | null;
	immutable: boolean;
	applied: boolean;
}

interface TransactionPlan {
	transactionId: string;
	stageScope: string;
	idempotencyKey: string;
	requestDigest: string;
	files: PlanFile[];
}

interface PublicationReceipt {
	requestDigest: string;
	result: PublicationResult;
}

async function exists(file: string): Promise<boolean> {
	try {
		await stat(file);
		return true;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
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

async function durableWrite(file: string, content: string): Promise<void> {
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

async function writeJson(file: string, value: unknown): Promise<void> {
	await durableWrite(file, `${JSON.stringify(value, null, 2)}\n`);
}

async function readJson<T>(file: string): Promise<T> {
	return JSON.parse(await readFile(file, "utf8")) as T;
}

function assertScope(value: string): void {
	if (!/^[a-z0-9][a-z0-9._-]*$/i.test(value) || value.includes("..")) {
		throw new KernelError("UNSAFE_PUBLICATION_SCOPE", value);
	}
}

function assertTarget(value: string): void {
	if (
		path.isAbsolute(value) ||
		value.length === 0 ||
		value.split(/[\\/]/).includes("..")
	) {
		throw new KernelError("UNSAFE_PUBLICATION_TARGET", value);
	}
}

export class FilePublicationTransaction implements PublicationTransaction {
	private readonly queues = new Map<string, Promise<void>>();

	constructor(
		readonly projectRoot: string,
		readonly cacheRoot: string,
	) {}

	async withReadLock<T>(
		stageScope: string,
		read: () => Promise<T>,
	): Promise<T> {
		return this.withStageLock(stageScope, async () => {
			await this.recoverLocked(stageScope);
			return read();
		});
	}

	async recover(stageScope: string): Promise<void> {
		await this.withStageLock(stageScope, () => this.recoverLocked(stageScope));
	}

	async getCommitted(
		stageScope: string,
		idempotencyKey: string,
	): Promise<PublicationResult | undefined> {
		return this.withStageLock(stageScope, async () => {
			await this.recoverLocked(stageScope);
			const receiptFile = this.receiptFile(stageScope, idempotencyKey);
			if (!(await exists(receiptFile))) return undefined;
			return (await readJson<PublicationReceipt>(receiptFile)).result;
		});
	}

	async commit(request: PublicationRequest): Promise<PublicationResult> {
		assertScope(request.stageScope);
		if (request.files.length === 0) {
			throw new KernelError("PUBLICATION_SET_EMPTY", request.stageScope);
		}
		const normalized = {
			stageScope: request.stageScope,
			files: request.files.map((file) => ({
				target: file.target,
				contentDigest: sha256(file.content),
				...(file.expectedCurrentDigest !== undefined
					? { expectedCurrentDigest: file.expectedCurrentDigest }
					: {}),
				immutable: file.immutable ?? false,
			})),
		};
		const requestDigest = sha256(normalized);
		return this.withStageLock(request.stageScope, async () => {
			await this.recoverLocked(request.stageScope);
			const receiptFile = this.receiptFile(
				request.stageScope,
				request.idempotencyKey,
			);
			if (await exists(receiptFile)) {
				const receipt = await readJson<PublicationReceipt>(receiptFile);
				if (receipt.requestDigest !== requestDigest) {
					throw new KernelError(
						"IDEMPOTENCY_KEY_REUSED",
						request.idempotencyKey,
					);
				}
				return receipt.result;
			}

			const transactionId = crypto.randomUUID();
			const transactionRoot = this.transactionRoot(
				request.stageScope,
				transactionId,
			);
			const plan: TransactionPlan = {
				transactionId,
				stageScope: request.stageScope,
				idempotencyKey: request.idempotencyKey,
				requestDigest,
				files: [],
			};
			for (const [index, file] of request.files.entries()) {
				assertTarget(file.target);
				const staged = `files/${String(index).padStart(4, "0")}`;
				await durableWrite(path.join(transactionRoot, staged), file.content);
				plan.files.push({
					target: file.target,
					staged,
					digest: sha256(file.content),
					expectedCurrentDigest: file.expectedCurrentDigest,
					immutable: file.immutable ?? false,
					applied: false,
				});
			}
			await writeJson(path.join(transactionRoot, "plan.json"), plan);
			for (const file of plan.files) {
				const content = await readFile(
					path.join(transactionRoot, file.staged),
					"utf8",
				);
				if (sha256(content) !== file.digest) {
					throw new KernelError(
						"PUBLICATION_STAGED_DIGEST_MISMATCH",
						file.target,
					);
				}
			}
			await writeJson(path.join(transactionRoot, "commit.json"), {
				transactionId,
				requestDigest,
				committedAt: new Date().toISOString(),
			});
			const result = await this.applyCommitted(transactionRoot, plan);
			await writeJson(receiptFile, { requestDigest, result });
			await rm(transactionRoot, { recursive: true, force: true });
			return result;
		});
	}

	private async recoverLocked(stageScope: string): Promise<void> {
		const root = path.join(this.cacheRoot, "transactions", stageScope);
		let directories: string[];
		try {
			directories = await readdir(root);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
			throw error;
		}
		for (const directory of directories.sort()) {
			const transactionRoot = path.join(root, directory);
			if (!(await exists(path.join(transactionRoot, "plan.json")))) continue;
			if (!(await exists(path.join(transactionRoot, "commit.json")))) {
				await rm(transactionRoot, { recursive: true, force: true });
				continue;
			}
			const plan = await readJson<TransactionPlan>(
				path.join(transactionRoot, "plan.json"),
			);
			const result = await this.applyCommitted(transactionRoot, plan);
			await writeJson(this.receiptFile(stageScope, plan.idempotencyKey), {
				requestDigest: plan.requestDigest,
				result,
			});
			await rm(transactionRoot, { recursive: true, force: true });
		}
	}

	private async applyCommitted(
		transactionRoot: string,
		plan: TransactionPlan,
	): Promise<PublicationResult> {
		for (const file of plan.files) {
			assertTarget(file.target);
			const target = path.resolve(this.projectRoot, file.target);
			const relative = path.relative(this.projectRoot, target);
			if (relative.startsWith("..") || path.isAbsolute(relative)) {
				throw new KernelError("UNSAFE_PUBLICATION_TARGET", file.target);
			}
			const targetExists = await exists(target);
			const targetDigest = targetExists
				? sha256(await readFile(target, "utf8"))
				: null;
			if (targetDigest === file.digest) {
				file.applied = true;
				continue;
			}
			if (file.applied) {
				throw new KernelError("PUBLICATION_TARGET_DIVERGED", file.target);
			}
			if (file.immutable && targetExists) {
				throw new KernelError(
					"IMMUTABLE_PUBLICATION_TARGET_EXISTS",
					file.target,
				);
			}
			if (
				file.expectedCurrentDigest !== undefined &&
				targetDigest !== file.expectedCurrentDigest
			) {
				throw new KernelError("PUBLICATION_PRECONDITION_FAILED", file.target);
			}
			const staged = path.join(transactionRoot, file.staged);
			if (!(await exists(staged))) {
				throw new KernelError("PUBLICATION_STAGED_FILE_MISSING", file.target);
			}
			if (sha256(await readFile(staged, "utf8")) !== file.digest) {
				throw new KernelError(
					"PUBLICATION_STAGED_DIGEST_MISMATCH",
					file.target,
				);
			}
			await mkdir(path.dirname(target), { recursive: true });
			await rename(staged, target);
			await syncDirectory(path.dirname(target));
			file.applied = true;
			await writeJson(path.join(transactionRoot, "plan.json"), plan);
		}
		await writeJson(path.join(transactionRoot, "complete.json"), {
			transactionId: plan.transactionId,
			completedAt: new Date().toISOString(),
		});
		return {
			transactionId: plan.transactionId,
			files: plan.files.map((file) => ({
				target: file.target,
				digest: file.digest,
			})),
		};
	}

	private transactionRoot(stageScope: string, transactionId: string): string {
		return path.join(this.cacheRoot, "transactions", stageScope, transactionId);
	}

	private receiptFile(stageScope: string, key: string): string {
		return path.join(
			this.cacheRoot,
			"idempotency",
			"publication",
			stageScope,
			`${sha256(key)}.json`,
		);
	}

	private async withStageLock<T>(
		stageScope: string,
		work: () => Promise<T>,
	): Promise<T> {
		assertScope(stageScope);
		const previous = this.queues.get(stageScope) ?? Promise.resolve();
		let release: () => void = () => {};
		const current = new Promise<void>((resolve) => {
			release = resolve;
		});
		const chain = previous.then(() => current);
		this.queues.set(stageScope, chain);
		await previous;
		const lock = path.join(
			this.cacheRoot,
			"locks",
			"publication",
			`${stageScope}.lock`,
		);
		await mkdir(path.dirname(lock), { recursive: true });
		const deadline = Date.now() + 5_000;
		try {
			while (true) {
				try {
					await mkdir(lock);
					break;
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
					if (Date.now() >= deadline) {
						throw new KernelError("PUBLICATION_LOCK_TIMEOUT", stageScope);
					}
					await new Promise((resolve) => setTimeout(resolve, 20));
				}
			}
			return await work();
		} finally {
			await rm(lock, { recursive: true, force: true });
			release();
			if (this.queues.get(stageScope) === chain) this.queues.delete(stageScope);
		}
	}
}
