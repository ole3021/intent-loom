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

import { IntentTestError } from "../contracts/errors.ts";
import type {
	LoadedResource,
	LoadedWorkflow,
	RecordValue,
	RuntimeSnapshot,
} from "../contracts/types.ts";

const executionIdPattern = /^exec-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{8}$/;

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

function requiredObject(value: unknown, label: string): RecordValue {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must be an object`,
		);
	}
	return value as RecordValue;
}

function requiredText(value: unknown, label: string): string {
	if (typeof value !== "string" || value.trim() === "") {
		throw new IntentTestError(
			"INVALID_DEFINITION",
			`${label} must be a non-empty string`,
		);
	}
	return value;
}

export function sha256(content: string): string {
	return createHash("sha256").update(content).digest("hex");
}

export function resolveWorkspacePath(
	workspaceRoot: string,
	path: string,
): string {
	const root = resolve(workspaceRoot);
	const target = resolve(root, path);
	if (!isContainedPath(root, target)) {
		throw new IntentTestError(
			"PATH_OUTSIDE_WORKSPACE",
			`Path escapes workspace: ${path}`,
		);
	}
	return target;
}

/**
 * Resolve a path against the real workspace root and reject every existing
 * symbolic-link component below that root. Nonexistent descendants remain valid
 * so controlled execution directories and files can be created.
 */
export async function resolveWorkspacePathSafely(
	workspaceRoot: string,
	path: string,
): Promise<string> {
	const lexicalRoot = resolve(workspaceRoot);
	const lexicalTarget = resolveWorkspacePath(lexicalRoot, path);
	let realRoot: string;
	try {
		realRoot = await realpath(lexicalRoot);
	} catch (error) {
		if (hasErrorCode(error, "ENOENT")) {
			throw new IntentTestError(
				"PATH_OUTSIDE_WORKSPACE",
				`Workspace root does not exist: ${workspaceRoot}`,
			);
		}
		throw error;
	}

	const pathFromRoot = relative(lexicalRoot, lexicalTarget);
	const components =
		pathFromRoot === "" ? [] : pathFromRoot.split(sep).filter(Boolean);
	let current = realRoot;
	for (const component of components) {
		current = join(current, component);
		let status: Awaited<ReturnType<typeof lstat>>;
		try {
			status = await lstat(current);
		} catch (error) {
			if (hasErrorCode(error, "ENOENT")) break;
			throw error;
		}
		if (status.isSymbolicLink()) {
			throw new IntentTestError(
				"PATH_OUTSIDE_WORKSPACE",
				`Path traverses a symbolic link: ${path}`,
			);
		}
		const canonicalCurrent = await realpath(current);
		if (!isContainedPath(realRoot, canonicalCurrent)) {
			throw new IntentTestError(
				"PATH_OUTSIDE_WORKSPACE",
				`Path escapes workspace: ${path}`,
			);
		}
	}

	return resolve(realRoot, ...components);
}

export async function readWorkspaceText(
	workspaceRoot: string,
	path: string,
): Promise<string> {
	return readFile(
		await resolveWorkspacePathSafely(workspaceRoot, path),
		"utf8",
	);
}

async function atomicWriteWorkspaceText(
	workspaceRoot: string,
	path: string,
	content: string,
): Promise<void> {
	const target = await resolveWorkspacePathSafely(workspaceRoot, path);
	const temporaryPath = join(
		dirname(target),
		`.${basename(target)}.${randomUUID()}.tmp`,
	);
	const handle = await open(temporaryPath, "wx", 0o666);
	let handleIsOpen = true;
	try {
		await handle.writeFile(content, "utf8");
		await handle.sync();
		await handle.close();
		handleIsOpen = false;

		const revalidatedTarget = await resolveWorkspacePathSafely(
			workspaceRoot,
			path,
		);
		if (revalidatedTarget !== target) {
			throw new IntentTestError(
				"PATH_OUTSIDE_WORKSPACE",
				`Workspace path changed while writing: ${path}`,
			);
		}
		await rename(temporaryPath, target);
	} finally {
		if (handleIsOpen) {
			await handle.close().catch(() => undefined);
		}
		await rm(temporaryPath, { force: true }).catch(() => undefined);
	}
}

export async function writeWorkspaceText(
	workspaceRoot: string,
	path: string,
	content: string,
): Promise<void> {
	await atomicWriteWorkspaceText(workspaceRoot, path, content);
}

export async function createWorkspaceDirectory(
	workspaceRoot: string,
	path: string,
): Promise<void> {
	const target = await resolveWorkspacePathSafely(workspaceRoot, path);
	await mkdir(target, { recursive: true });
	const revalidatedTarget = await resolveWorkspacePathSafely(
		workspaceRoot,
		path,
	);
	if (revalidatedTarget !== target) {
		throw new IntentTestError(
			"PATH_OUTSIDE_WORKSPACE",
			`Workspace path changed while creating: ${path}`,
		);
	}
}

export function executionPath(executionId: string, filename: string): string {
	if (!executionIdPattern.test(executionId)) {
		throw new IntentTestError(
			"INVALID_EXECUTION_ID",
			`Invalid execution id: ${executionId}`,
		);
	}
	return `.loom/executions/${executionId}/${filename}`;
}

export function createExecutionId(): string {
	const timestamp = new Date()
		.toISOString()
		.replaceAll("-", "")
		.replaceAll(":", "")
		.replace(/\.[0-9]{3}Z$/, "Z");
	return `exec-${timestamp}-${randomUUID().slice(0, 8)}`;
}

export async function createExecutionDirectory(
	workspaceRoot: string,
	executionId: string,
): Promise<void> {
	const path = executionPath(executionId, "");
	await createWorkspaceDirectory(workspaceRoot, path);
}

export async function readExecutionJson(
	workspaceRoot: string,
	executionId: string,
	filename: string,
): Promise<RecordValue> {
	const path = executionPath(executionId, filename);
	try {
		return requiredObject(
			JSON.parse(await readWorkspaceText(workspaceRoot, path)),
			path,
		);
	} catch (error) {
		if (error instanceof IntentTestError) {
			throw error;
		}
		throw new IntentTestError(
			"INVALID_JSON",
			`${path}: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
}

export async function writeExecutionJson(
	workspaceRoot: string,
	executionId: string,
	filename: string,
	value: unknown,
): Promise<void> {
	await atomicWriteWorkspaceText(
		workspaceRoot,
		executionPath(executionId, filename),
		`${JSON.stringify(value, null, 2)}\n`,
	);
}

export async function readExecutionText(
	workspaceRoot: string,
	executionId: string,
	filename: string,
): Promise<string> {
	return readWorkspaceText(workspaceRoot, executionPath(executionId, filename));
}

export async function writeExecutionText(
	workspaceRoot: string,
	executionId: string,
	filename: string,
	content: string,
): Promise<void> {
	await atomicWriteWorkspaceText(
		workspaceRoot,
		executionPath(executionId, filename),
		content,
	);
}

export function createRuntimeSnapshot(
	workflow: LoadedWorkflow,
	resources: Array<LoadedResource<unknown>>,
): RuntimeSnapshot {
	return {
		schemaVersion: "intent-loom.runtime-snapshot/v1alpha1",
		workflow: {
			ref: workflow.definition.id,
			path: workflow.path,
			digest: workflow.digest,
		},
		resources: resources.map(({ ref, path, digest }) => ({
			ref,
			path,
			digest,
		})),
	};
}

export async function verifyRuntimeSnapshot(
	workspaceRoot: string,
	snapshot: RecordValue,
): Promise<void> {
	const resources = snapshot.resources;
	if (!Array.isArray(resources)) {
		throw new IntentTestError(
			"INVALID_SNAPSHOT",
			"snapshot.resources must be an array",
		);
	}
	const entries = [
		requiredObject(snapshot.workflow, "snapshot.workflow"),
		...resources.map((item, index) =>
			requiredObject(item, `snapshot.resources[${index}]`),
		),
	];
	for (const entry of entries) {
		const path = requiredText(entry.path, "snapshot.path");
		const expectedDigest = requiredText(entry.digest, "snapshot.digest");
		const content = await readWorkspaceText(workspaceRoot, path);
		if (sha256(content) !== expectedDigest) {
			throw new IntentTestError(
				"STALE_RESOURCE",
				`Resource changed after prepare: ${path}`,
			);
		}
	}
}
