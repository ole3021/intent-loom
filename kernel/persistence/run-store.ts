import { createHash, randomUUID } from "node:crypto";
import {
	lstat,
	mkdir,
	open,
	readFile,
	realpath,
	rename,
	rm,
} from "node:fs/promises";
import {
	basename,
	dirname,
	isAbsolute,
	join,
	relative,
	resolve,
	sep,
} from "node:path";

import { errorMessage, KernelError } from "../core/errors.ts";
import type { JsonObject, RunDefinition, RunRecord } from "../core/types.ts";

const runIdPattern = /^run-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{8}$/;
const artifactSlotPattern = /^[a-z][a-z0-9-]*$/;

function hasErrorCode(error: unknown, code: string): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		error.code === code
	);
}

function isContainedPath(root: string, target: string): boolean {
	const pathFromRoot = relative(root, target);
	return (
		pathFromRoot === "" ||
		(pathFromRoot !== ".." &&
			!pathFromRoot.startsWith(`..${sep}`) &&
			!isAbsolute(pathFromRoot))
	);
}

export function sha256(content: string): string {
	return createHash("sha256").update(content).digest("hex");
}

export function stableJson(value: unknown): string {
	if (Array.isArray(value)) {
		return `[${value.map(stableJson).join(",")}]`;
	}
	if (typeof value === "object" && value !== null) {
		const entries = Object.entries(value as JsonObject).sort(([a], [b]) =>
			a.localeCompare(b),
		);
		return `{${entries
			.map(([key, child]) => `${JSON.stringify(key)}:${stableJson(child)}`)
			.join(",")}}`;
	}
	return JSON.stringify(value);
}

export function createRunId(now = new Date()): string {
	const timestamp = now
		.toISOString()
		.replaceAll("-", "")
		.replaceAll(":", "")
		.replace(/\.[0-9]{3}Z$/, "Z");
	return `run-${timestamp}-${randomUUID().slice(0, 8)}`;
}

export async function resolveWorkspacePathSafely(
	workspaceRoot: string,
	path: string,
): Promise<string> {
	const lexicalRoot = resolve(workspaceRoot);
	const lexicalTarget = resolve(lexicalRoot, path);
	if (!isContainedPath(lexicalRoot, lexicalTarget)) {
		throw new KernelError(
			"PATH_OUTSIDE_WORKSPACE",
			`Path escapes workspace: ${path}`,
		);
	}

	let realRoot: string;
	try {
		realRoot = await realpath(lexicalRoot);
	} catch (error) {
		throw new KernelError(
			"INVALID_WORKSPACE",
			`Workspace root is unavailable: ${workspaceRoot}`,
			{ cause: error },
		);
	}

	const pathFromRoot = relative(lexicalRoot, lexicalTarget);
	const components =
		pathFromRoot === "" ? [] : pathFromRoot.split(sep).filter(Boolean);
	let current = realRoot;
	for (const component of components) {
		current = join(current, component);
		try {
			const status = await lstat(current);
			if (status.isSymbolicLink()) {
				throw new KernelError(
					"PATH_OUTSIDE_WORKSPACE",
					`Path traverses a symbolic link: ${path}`,
				);
			}
			const canonical = await realpath(current);
			if (!isContainedPath(realRoot, canonical)) {
				throw new KernelError(
					"PATH_OUTSIDE_WORKSPACE",
					`Path escapes workspace: ${path}`,
				);
			}
		} catch (error) {
			if (hasErrorCode(error, "ENOENT")) break;
			throw error;
		}
	}
	return resolve(realRoot, ...components);
}

export async function readWorkspaceText(
	workspaceRoot: string,
	path: string,
): Promise<string> {
	try {
		return await readFile(
			await resolveWorkspacePathSafely(workspaceRoot, path),
			"utf8",
		);
	} catch (error) {
		if (error instanceof KernelError) throw error;
		throw new KernelError(
			"RESOURCE_NOT_FOUND",
			`Cannot read ${path}: ${errorMessage(error)}`,
			{ cause: error },
		);
	}
}

export async function writeWorkspaceText(
	workspaceRoot: string,
	path: string,
	content: string,
): Promise<void> {
	const target = await resolveWorkspacePathSafely(workspaceRoot, path);
	await mkdir(dirname(target), { recursive: true });
	const revalidatedTarget = await resolveWorkspacePathSafely(
		workspaceRoot,
		path,
	);
	if (target !== revalidatedTarget) {
		throw new KernelError(
			"PATH_OUTSIDE_WORKSPACE",
			`Workspace path changed while preparing ${path}`,
		);
	}

	const temporaryPath = join(
		dirname(target),
		`.${basename(target)}.${randomUUID()}.tmp`,
	);
	const handle = await open(temporaryPath, "wx", 0o600);
	let openHandle = true;
	try {
		await handle.writeFile(content, "utf8");
		await handle.sync();
		await handle.close();
		openHandle = false;
		const finalTarget = await resolveWorkspacePathSafely(workspaceRoot, path);
		if (finalTarget !== target) {
			throw new KernelError(
				"PATH_OUTSIDE_WORKSPACE",
				`Workspace path changed while writing ${path}`,
			);
		}
		await rename(temporaryPath, target);
	} finally {
		if (openHandle) await handle.close().catch(() => undefined);
		await rm(temporaryPath, { force: true }).catch(() => undefined);
	}
}

function runPath(runId: string, filename: string): string {
	if (!runIdPattern.test(runId)) {
		throw new KernelError("INVALID_RUN_ID", `Invalid Run ID: ${runId}`);
	}
	return `.loom/kernel-runs/${runId}/${filename}`;
}

export function artifactPath(runId: string, slot: string): string {
	if (!runIdPattern.test(runId)) {
		throw new KernelError("INVALID_RUN_ID", `Invalid Run ID: ${runId}`);
	}
	if (!artifactSlotPattern.test(slot)) {
		throw new KernelError(
			"INVALID_ARTIFACT_SLOT",
			`Invalid Artifact output slot: ${slot}`,
		);
	}
	return `.loom/kernel-artifacts/${runId}/${slot}.json`;
}

async function readJson<T>(
	workspaceRoot: string,
	path: string,
	label: string,
): Promise<T> {
	try {
		return JSON.parse(await readWorkspaceText(workspaceRoot, path)) as T;
	} catch (error) {
		if (error instanceof KernelError && error.code !== "RESOURCE_NOT_FOUND") {
			throw error;
		}
		throw new KernelError(
			"INVALID_PERSISTED_STATE",
			`Cannot load ${label}: ${errorMessage(error)}`,
			{ cause: error },
		);
	}
}

export class RunStore {
	readonly workspaceRoot: string;

	constructor(workspaceRoot: string) {
		this.workspaceRoot = resolve(workspaceRoot);
	}

	async create(definition: RunDefinition, run: RunRecord): Promise<void> {
		await writeWorkspaceText(
			this.workspaceRoot,
			runPath(run.id, "definition.json"),
			`${JSON.stringify(definition, null, 2)}\n`,
		);
		await this.saveRun(run);
	}

	async saveRun(run: RunRecord): Promise<void> {
		await writeWorkspaceText(
			this.workspaceRoot,
			runPath(run.id, "run.json"),
			`${JSON.stringify(run, null, 2)}\n`,
		);
	}

	async loadDefinition(runId: string): Promise<RunDefinition> {
		return readJson<RunDefinition>(
			this.workspaceRoot,
			runPath(runId, "definition.json"),
			`Run Definition for ${runId}`,
		);
	}

	async loadRun(runId: string): Promise<RunRecord> {
		return readJson<RunRecord>(
			this.workspaceRoot,
			runPath(runId, "run.json"),
			`Run ${runId}`,
		);
	}

	async saveArtifacts(
		runId: string,
		artifacts: Record<string, JsonObject>,
	): Promise<Record<string, string>> {
		const paths: Record<string, string> = {};
		for (const [slot, artifact] of Object.entries(artifacts)) {
			const path = artifactPath(runId, slot);
			await writeWorkspaceText(
				this.workspaceRoot,
				path,
				`${JSON.stringify(artifact, null, 2)}\n`,
			);
			paths[slot] = path;
		}
		return paths;
	}

	async loadArtifacts(
		runId: string,
		slots: string[],
	): Promise<Record<string, JsonObject>> {
		const artifacts: Record<string, JsonObject> = {};
		for (const slot of slots) {
			artifacts[slot] = await readJson<JsonObject>(
				this.workspaceRoot,
				artifactPath(runId, slot),
				`Artifact output ${slot} for ${runId}`,
			);
		}
		return artifacts;
	}
}
