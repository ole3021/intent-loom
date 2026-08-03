import { createHash, randomUUID } from "node:crypto";
import {
	link,
	lstat,
	mkdir,
	open,
	readdir,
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
import type {
	BaseMergeContractSnapshot,
	BaseMergeLedgerEntry,
	BaseSnapshot,
	CompletionManifest,
	ConflictReport,
	GateResult,
	JsonObject,
	RunDefinition,
	RunEvent,
	RunRecord,
} from "../core/types.ts";

const runIdPattern = /^run-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{8}$/;
const artifactSlotPattern = /^[a-z][a-z0-9-]*$/;
const baseRefPattern = /^base\/([a-z][a-z0-9-]*)$/;
const stageRefPattern = /^stage\/([a-z][a-z0-9-]*)$/;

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

async function writeImmutableWorkspaceText(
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
			`Workspace path changed while preparing immutable ${path}`,
		);
	}
	const temporaryPath = join(
		dirname(target),
		`.${basename(target)}.${randomUUID()}.tmp`,
	);
	const handle = await open(temporaryPath, "wx", 0o600);
	try {
		await handle.writeFile(content, "utf8");
		await handle.sync();
		await handle.close();
		try {
			await link(temporaryPath, target);
		} catch (error) {
			if (hasErrorCode(error, "EEXIST")) {
				throw new KernelError(
					"IMMUTABLE_RECORD_EXISTS",
					`Immutable record already exists: ${path}`,
					{ cause: error },
				);
			}
			throw error;
		}
	} finally {
		await handle.close().catch(() => undefined);
		await rm(temporaryPath, { force: true }).catch(() => undefined);
	}
}

function runPath(runId: string, filename: string): string {
	if (!runIdPattern.test(runId)) {
		throw new KernelError("INVALID_RUN_ID", `Invalid Run ID: ${runId}`);
	}
	return `.loom/kernel-runs/${runId}/${filename}`;
}

function runEventPath(runId: string, sequence: number): string {
	if (!Number.isSafeInteger(sequence) || sequence < 1) {
		throw new KernelError(
			"INVALID_RUN_EVENT",
			`Invalid Run event sequence: ${sequence}`,
		);
	}
	return runPath(runId, `events/${String(sequence).padStart(8, "0")}.json`);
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

function baseId(baseRef: string): string {
	const match = baseRefPattern.exec(baseRef);
	if (!match) {
		throw new KernelError(
			"INVALID_BASE_REF",
			`Invalid Base reference: ${baseRef}`,
		);
	}
	return match[1] as string;
}

export function baseOwnerStageRef(baseRef: string): string {
	return `stage/${baseId(baseRef)}`;
}

export function emptyBaseSnapshot(
	baseRef: string,
	createdAt = new Date().toISOString(),
): BaseSnapshot {
	return {
		schemaVersion: "intent-loom.base/v1",
		baseRef,
		ownerStageRef: baseOwnerStageRef(baseRef),
		version: 0,
		document: {},
		contentDigest: sha256(stableJson({})),
		createdAt,
	};
}

function baseVersionPath(baseRef: string, version: number): string {
	if (!Number.isSafeInteger(version) || version <= 0) {
		throw new KernelError(
			"INVALID_BASE_VERSION",
			`Invalid Base version: ${version}`,
		);
	}
	return `.intent-loom/bases/${baseId(baseRef)}/versions/${String(version).padStart(8, "0")}.json`;
}

function baseManifestDirectory(baseRef: string): string {
	return `.intent-loom/bases/${baseId(baseRef)}/manifests`;
}

function baseManifestPath(
	baseRef: string,
	version: number,
	runId: string,
): string {
	if (!runIdPattern.test(runId)) {
		throw new KernelError("INVALID_RUN_ID", `Invalid Run ID: ${runId}`);
	}
	return `${baseManifestDirectory(baseRef)}/${String(version).padStart(8, "0")}-${runId}.json`;
}

function baseLedgerEntryPath(
	baseRef: string,
	version: number,
	output: string,
): string {
	if (!artifactSlotPattern.test(output)) {
		throw new KernelError(
			"INVALID_ARTIFACT_SLOT",
			`Invalid Artifact output slot: ${output}`,
		);
	}
	return `.intent-loom/bases/${baseId(baseRef)}/ledger/${String(version).padStart(8, "0")}/${output}.json`;
}

function assertBaseSnapshot(value: BaseSnapshot, baseRef: string): void {
	if (
		value.schemaVersion !== "intent-loom.base/v1" ||
		value.baseRef !== baseRef ||
		value.ownerStageRef !== baseOwnerStageRef(baseRef) ||
		!Number.isSafeInteger(value.version) ||
		value.version < 1 ||
		typeof value.document !== "object" ||
		value.document === null ||
		Array.isArray(value.document) ||
		value.contentDigest !== sha256(stableJson(value.document))
	) {
		throw new KernelError(
			"INVALID_PERSISTED_STATE",
			`Persisted Base ${baseRef} is invalid`,
		);
	}
}

export interface CompletionPublication {
	artifacts: Record<string, JsonObject>;
	artifactRefs: Record<string, string>;
	gateResults: Record<string, GateResult>;
	baseDocument: JsonObject;
	mergeContract: BaseMergeContractSnapshot;
}

export interface PublishedCompletion {
	artifactPaths: Record<string, string>;
	baseSnapshot: BaseSnapshot;
	manifest: CompletionManifest;
	ledgerEntries: BaseMergeLedgerEntry[];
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

	async appendRunEvent(runId: string, event: RunEvent): Promise<void> {
		if (event.schemaVersion !== "intent-loom.run-event/v1") {
			throw new KernelError(
				"INVALID_RUN_EVENT",
				"Unsupported Run event schema version",
			);
		}
		await writeImmutableWorkspaceText(
			this.workspaceRoot,
			runEventPath(runId, event.sequence),
			`${JSON.stringify(event, null, 2)}\n`,
		);
	}

	async loadRunEvents(runId: string): Promise<RunEvent[]> {
		const directory = runPath(runId, "events");
		let filenames: string[];
		try {
			filenames = await readdir(
				await resolveWorkspacePathSafely(this.workspaceRoot, directory),
			);
		} catch (error) {
			if (hasErrorCode(error, "ENOENT")) return [];
			throw error;
		}
		const events = await Promise.all(
			filenames
				.sort()
				.map(async (filename) =>
					readJson<RunEvent>(
						this.workspaceRoot,
						`${directory}/${filename}`,
						`Run event ${runId}/${filename}`,
					),
				),
		);
		for (const [index, event] of events.entries()) {
			if (
				event.schemaVersion !== "intent-loom.run-event/v1" ||
				event.sequence !== index + 1 ||
				typeof event.stageRef !== "string" ||
				event.stageRef.length === 0
			) {
				throw new KernelError(
					"INVALID_PERSISTED_STATE",
					`Run ${runId} contains an invalid event at sequence ${index + 1}`,
				);
			}
		}
		return events;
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
		const run = await this.loadRun(runId);
		if (run.status !== "completed" || !run.completionManifest) {
			throw new KernelError(
				"ARTIFACT_NOT_PUBLISHED",
				`Run ${runId} has no published Completion Manifest`,
			);
		}
		const artifacts: Record<string, JsonObject> = {};
		for (const slot of slots) {
			const record = run.completionManifest.artifacts.find(
				(artifact) => artifact.output === slot,
			);
			if (!record || record.path !== artifactPath(runId, slot)) {
				throw new KernelError(
					"INVALID_PERSISTED_STATE",
					`Completion Manifest for ${runId} does not publish Artifact output ${slot}`,
				);
			}
			const value = await readJson<JsonObject>(
				this.workspaceRoot,
				record.path,
				`Artifact output ${slot} for ${runId}`,
			);
			if (record.digest !== sha256(stableJson(value))) {
				throw new KernelError(
					"INVALID_PERSISTED_STATE",
					`Artifact output ${slot} does not match its Completion Manifest digest`,
				);
			}
			artifacts[slot] = value;
		}
		return artifacts;
	}

	async loadBase(baseRef: string): Promise<BaseSnapshot | undefined> {
		const manifests = await this.loadBaseManifests(baseRef);
		if (manifests.length === 0) return undefined;
		manifests.sort((left, right) => left.base.version - right.base.version);
		const latest = manifests.at(-1) as CompletionManifest;
		return this.loadPublishedBaseVersion(
			baseRef,
			latest.base.version,
			latest.base.digest,
			manifests,
		);
	}

	async loadBaseVersion(
		baseRef: string,
		version: number,
		digest: string,
	): Promise<BaseSnapshot> {
		return this.loadPublishedBaseVersion(baseRef, version, digest);
	}

	private async loadPublishedBaseVersion(
		baseRef: string,
		version: number,
		digest: string,
		knownManifests?: CompletionManifest[],
	): Promise<BaseSnapshot> {
		const manifests = knownManifests ?? (await this.loadBaseManifests(baseRef));
		const matching = manifests.filter(
			(manifest) =>
				manifest.base.version === version && manifest.base.digest === digest,
		);
		if (matching.length !== 1) {
			throw new KernelError(
				"INVALID_PERSISTED_STATE",
				`Base ${baseRef} does not have exactly one published Manifest for version ${version} and digest ${digest}`,
			);
		}
		const manifest = matching[0] as CompletionManifest;
		const snapshot = await readJson<BaseSnapshot>(
			this.workspaceRoot,
			manifest.base.path,
			`Base ${baseRef} version ${version}`,
		);
		assertBaseSnapshot(snapshot, baseRef);
		if (snapshot.version !== version || snapshot.contentDigest !== digest) {
			throw new KernelError(
				"INVALID_PERSISTED_STATE",
				`Base ${baseRef} does not match its published Completion Manifest`,
			);
		}
		return snapshot;
	}

	async publishCompletion(
		run: RunRecord,
		definition: RunDefinition,
		publication: CompletionPublication,
	): Promise<PublishedCompletion> {
		const baseRef = definition.stage.definition.base.ref;
		const ownerStageRef = definition.stage.ref;
		if (
			!stageRefPattern.test(ownerStageRef) ||
			ownerStageRef !== baseOwnerStageRef(baseRef)
		) {
			throw new KernelError(
				"BASE_WRITE_FORBIDDEN",
				`Stage ${ownerStageRef} cannot write ${baseRef}; only ${baseOwnerStageRef(baseRef)} owns it`,
			);
		}
		if (!runIdPattern.test(run.id)) {
			throw new KernelError("INVALID_RUN_ID", `Invalid Run ID: ${run.id}`);
		}
		const outputs = Object.keys(publication.artifacts).sort();
		const declaredOutputs = Object.keys(
			definition.stage.definition.outputs,
		).sort();
		if (outputs.length === 0) {
			throw new KernelError(
				"INVALID_BASE_WRITE",
				`Base ${baseRef} requires at least one verified Artifact`,
			);
		}
		if (
			outputs.length !== declaredOutputs.length ||
			outputs.some((output, index) => output !== declaredOutputs[index])
		) {
			throw new KernelError(
				"INVALID_BASE_WRITE",
				`Completion publication outputs must exactly match Stage ${ownerStageRef}: ${declaredOutputs.join(", ")}`,
			);
		}
		if (
			publication.mergeContract.ref !== definition.baseMergeContract.ref ||
			publication.mergeContract.version !==
				definition.baseMergeContract.version ||
			publication.mergeContract.digest !== definition.baseMergeContract.digest
		) {
			throw new KernelError(
				"BASE_MERGE_CONTRACT_MISMATCH",
				`Completion publication does not use the Base merge contract pinned by Run ${run.id}`,
			);
		}
		for (const output of outputs) {
			if (!artifactSlotPattern.test(output)) {
				throw new KernelError(
					"INVALID_ARTIFACT_SLOT",
					`Invalid Artifact output slot: ${output}`,
				);
			}
			if (publication.gateResults[output]?.verified !== true) {
				throw new KernelError(
					"UNVERIFIED_BASE_WRITE",
					`Base ${baseRef} cannot merge unverified Artifact output ${output}`,
				);
			}
		}
		const pinned = definition.baseSnapshots.owned;
		const current =
			(await this.loadBase(baseRef)) ?? emptyBaseSnapshot(baseRef);
		if (
			current.version !== pinned.version ||
			current.contentDigest !== pinned.contentDigest
		) {
			throw new KernelError(
				"BASE_SNAPSHOT_CONFLICT",
				`Base ${baseRef} changed after Run ${run.id} pinned version ${pinned.version}`,
			);
		}
		if (
			typeof publication.baseDocument !== "object" ||
			publication.baseDocument === null ||
			Array.isArray(publication.baseDocument)
		) {
			throw new KernelError(
				"INVALID_BASE_CANDIDATE",
				`Base merge contract ${publication.mergeContract.ref} must yield an object document`,
			);
		}
		const publishedAt = new Date().toISOString();
		const baseDigest = sha256(stableJson(publication.baseDocument));
		const snapshot: BaseSnapshot = {
			schemaVersion: "intent-loom.base/v1",
			baseRef,
			ownerStageRef,
			version: current.version + 1,
			document: structuredClone(publication.baseDocument),
			contentDigest: baseDigest,
			createdAt: publishedAt,
		};
		const artifactRecords = outputs.map((output) => {
			const value = publication.artifacts[output] as JsonObject;
			return {
				id: `${run.id}/${output}@1`,
				output,
				ref: publication.artifactRefs[output] ?? "",
				version: 1,
				digest: sha256(stableJson(value)),
				path: artifactPath(run.id, output),
			};
		});
		if (artifactRecords.some(({ ref }) => ref === "")) {
			throw new KernelError(
				"INVALID_BASE_WRITE",
				"Every published Artifact must have a declared resource reference",
			);
		}
		const manifestPath = baseManifestPath(baseRef, snapshot.version, run.id);
		const manifestId = `completion/${run.id}`;
		const intentDigest = sha256(stableJson(run.input));
		const ledgerEntries: BaseMergeLedgerEntry[] = artifactRecords.map(
			(artifact) => ({
				schemaVersion: "intent-loom.base-merge-ledger-entry/v1",
				id: `${baseRef}@${snapshot.version}:${artifact.id}`,
				baseRef,
				baseVersion: snapshot.version,
				baseDigest,
				mergeContract: structuredClone(publication.mergeContract),
				artifact: structuredClone(artifact),
				intent: {
					ref: `intent/${run.id}`,
					version: 1,
					digest: intentDigest,
				},
				sourceRunId: run.id,
				manifest: { id: manifestId, path: manifestPath },
				incorporatedAt: publishedAt,
			}),
		);
		const ledgerRecords = ledgerEntries.map((entry) => {
			const path = baseLedgerEntryPath(
				baseRef,
				snapshot.version,
				entry.artifact.path
					.split("/")
					.at(-1)
					?.replace(/\.json$/, "") ?? "",
			);
			return { entry, path, digest: sha256(stableJson(entry)) };
		});
		const basePath = baseVersionPath(baseRef, snapshot.version);
		const manifest: CompletionManifest = {
			schemaVersion: "intent-loom.completion-manifest/v1",
			id: manifestId,
			runId: run.id,
			workflowRef: run.workflowRef,
			stageRef: run.stageRef,
			artifacts: artifactRecords,
			base: {
				ref: baseRef,
				version: snapshot.version,
				digest: baseDigest,
				path: basePath,
			},
			ledgerEntries: ledgerRecords.map(({ entry, path, digest }) => ({
				id: entry.id,
				path,
				digest,
			})),
			handoff: {
				artifactIds: artifactRecords.map(({ id }) => id),
				baseRef,
				baseVersion: snapshot.version,
				baseDigest,
			},
			publishedAt,
		};

		for (const artifact of artifactRecords) {
			await writeImmutableWorkspaceText(
				this.workspaceRoot,
				artifact.path,
				`${JSON.stringify(publication.artifacts[artifact.output], null, 2)}\n`,
			);
		}
		await writeImmutableWorkspaceText(
			this.workspaceRoot,
			basePath,
			`${JSON.stringify(snapshot, null, 2)}\n`,
		);
		for (const { entry, path } of ledgerRecords) {
			await writeImmutableWorkspaceText(
				this.workspaceRoot,
				path,
				`${JSON.stringify(entry, null, 2)}\n`,
			);
		}
		// The manifest is the sole publication point. Readers ignore prepared files
		// until this immutable record exists.
		await writeImmutableWorkspaceText(
			this.workspaceRoot,
			manifestPath,
			`${JSON.stringify(manifest, null, 2)}\n`,
		);
		return {
			artifactPaths: Object.fromEntries(
				artifactRecords.map(({ output, path }) => [output, path]),
			),
			baseSnapshot: snapshot,
			manifest,
			ledgerEntries,
		};
	}

	async loadBaseLedger(baseRef: string): Promise<BaseMergeLedgerEntry[]> {
		const manifests = await this.loadBaseManifests(baseRef);
		const manifestById = new Map(
			manifests.map((manifest) => [manifest.id, manifest]),
		);
		const ledgerRoot = `.intent-loom/bases/${baseId(baseRef)}/ledger`;
		let versionDirectories: string[];
		try {
			versionDirectories = await readdir(
				await resolveWorkspacePathSafely(this.workspaceRoot, ledgerRoot),
			);
		} catch (error) {
			if (hasErrorCode(error, "ENOENT")) return [];
			throw error;
		}
		const entries: BaseMergeLedgerEntry[] = [];
		for (const versionDirectory of versionDirectories.sort()) {
			const directory = `${ledgerRoot}/${versionDirectory}`;
			const filenames = await readdir(
				await resolveWorkspacePathSafely(this.workspaceRoot, directory),
			);
			for (const filename of filenames.filter((name) =>
				name.endsWith(".json"),
			)) {
				const entry = await readJson<BaseMergeLedgerEntry>(
					this.workspaceRoot,
					`${directory}/${filename}`,
					`Base ledger entry ${baseRef}/${versionDirectory}/${filename}`,
				);
				const manifest = manifestById.get(entry.manifest.id);
				if (!manifest) continue;
				const manifestRecord = manifest.ledgerEntries.find(
					(record) => record.id === entry.id,
				);
				if (
					entry.schemaVersion !== "intent-loom.base-merge-ledger-entry/v1" ||
					entry.baseRef !== baseRef ||
					entry.manifest.path !==
						baseManifestPath(baseRef, manifest.base.version, manifest.runId) ||
					entry.baseVersion !== manifest.base.version ||
					entry.baseDigest !== manifest.base.digest ||
					entry.sourceRunId !== manifest.runId ||
					!manifestRecord ||
					manifestRecord.path !== `${directory}/${filename}` ||
					manifestRecord.digest !== sha256(stableJson(entry))
				) {
					throw new KernelError(
						"INVALID_PERSISTED_STATE",
						`Base ledger entry ${entry.id} does not match its Completion Manifest`,
					);
				}
				entries.push(entry);
			}
		}
		return entries.sort((left, right) => left.id.localeCompare(right.id));
	}

	async findBaseMergesForArtifact(
		artifactId: string,
	): Promise<BaseMergeLedgerEntry[]> {
		let baseDirectories: string[];
		try {
			baseDirectories = await readdir(
				await resolveWorkspacePathSafely(
					this.workspaceRoot,
					".intent-loom/bases",
				),
			);
		} catch (error) {
			if (hasErrorCode(error, "ENOENT")) return [];
			throw error;
		}
		const entries = await Promise.all(
			baseDirectories.map((id) => this.loadBaseLedger(`base/${id}`)),
		);
		return entries.flat().filter(({ artifact }) => artifact.id === artifactId);
	}

	async saveConflictReport(
		runId: string,
		report: ConflictReport,
	): Promise<string> {
		const path = runPath(runId, "conflict-report.json");
		await writeImmutableWorkspaceText(
			this.workspaceRoot,
			path,
			`${JSON.stringify(report, null, 2)}\n`,
		);
		return path;
	}

	private async loadBaseManifests(
		baseRef: string,
	): Promise<CompletionManifest[]> {
		const directory = baseManifestDirectory(baseRef);
		let filenames: string[];
		try {
			filenames = await readdir(
				await resolveWorkspacePathSafely(this.workspaceRoot, directory),
			);
		} catch (error) {
			if (hasErrorCode(error, "ENOENT")) return [];
			throw error;
		}
		const manifests: CompletionManifest[] = [];
		for (const filename of filenames.filter((name) => name.endsWith(".json"))) {
			const manifest = await readJson<CompletionManifest>(
				this.workspaceRoot,
				`${directory}/${filename}`,
				`Completion Manifest ${filename}`,
			);
			if (
				manifest.schemaVersion !== "intent-loom.completion-manifest/v1" ||
				manifest.base.ref !== baseRef ||
				manifest.base.path !==
					baseVersionPath(baseRef, manifest.base.version) ||
				manifest.id !== `completion/${manifest.runId}` ||
				filename !==
					basename(
						baseManifestPath(baseRef, manifest.base.version, manifest.runId),
					)
			) {
				throw new KernelError(
					"INVALID_PERSISTED_STATE",
					`Completion Manifest ${filename} is invalid for ${baseRef}`,
				);
			}
			manifests.push(manifest);
		}
		return manifests;
	}
}
