import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
	cloneJson,
	type JsonObject,
	type JsonValue,
	type PublicationTransaction,
	sha256,
} from "#kernel/api";
import { SolutionSemanticError } from "../application/executors.ts";
import type {
	CurrentSolutionSource,
	PublishedSolutionArtifact,
	PublishedSolutionResult,
	SolutionCandidate,
	SolutionPublicationContext,
	SolutionRepository,
} from "../domain/model.ts";
import {
	solutionSourceRef,
	solutionSpecPath,
	validateSolutionPublication,
} from "../domain/policies.ts";

function collectSources(
	artifacts: PublishedSolutionArtifact[],
): Map<string, CurrentSolutionSource> {
	const sources = new Map<string, CurrentSolutionSource>();
	for (const artifact of [...artifacts].sort((a, b) =>
		a.artifact.published_at.localeCompare(b.artifact.published_at),
	)) {
		for (const mutation of artifact.spec_mutations) {
			for (const change of mutation.source_changes) {
				const ref = solutionSourceRef(mutation.spec_ref, change.source_id);
				const previous = sources.get(ref);
				sources.set(ref, {
					specRef: mutation.spec_ref,
					sourceType: change.source_type,
					sourceId: change.source_id,
					snapshot: cloneJson(
						change.resulting as unknown as JsonValue,
					) as never,
					artifactRefs: [
						...(previous?.artifactRefs ?? []),
						artifact.artifact.id,
					],
				});
			}
		}
	}
	return sources;
}

function publishedArtifact(
	candidate: SolutionCandidate,
	id: string,
	publishedAt: string,
): PublishedSolutionArtifact {
	const body = cloneJson(
		candidate as unknown as JsonValue,
	) as unknown as SolutionCandidate;
	for (const mutation of body.spec_mutations) {
		for (const change of mutation.source_changes)
			change.resulting.artifact_id = id;
	}
	const affected = body.scope.affected_solution_specs.map((item) => ({
		spec_ref: item.spec_ref,
		revision: item.resulting_revision,
	}));
	return {
		...body,
		artifact: {
			id,
			kind: "solution_artifact",
			status: "published",
			published_at: publishedAt,
		},
		handoff: {
			solution_artifact_ref: id,
			affected_solution_spec_revisions: affected,
			trace_slice_ref: `intent/solution/trace.json#${id}`,
		},
	};
}

function renderSpec(
	specRef: string,
	revision: number,
	sources: CurrentSolutionSource[],
): string {
	const lines = [
		`# Solution Spec：${specRef}`,
		"",
		"> 当前设计事实由 Published Solution Artifacts 的最新 resulting 快照生成。",
		"",
		`- Spec ref：\`${specRef}\``,
		`- 当前 revision：\`${revision}\``,
		"",
	];
	for (const source of sources.sort((a, b) =>
		a.sourceId.localeCompare(b.sourceId),
	)) {
		lines.push(
			`## ${source.sourceId}@${source.snapshot.revision}`,
			"",
			`- 类型：\`${source.sourceType}\``,
			`- 状态：\`${source.snapshot.status}\``,
			`- Artifact：\`${source.snapshot.artifact_id}\``,
		);
		if (source.snapshot.retirement_reason)
			lines.push(`- 退役原因：${source.snapshot.retirement_reason}`);
		lines.push(
			"",
			"```json",
			JSON.stringify(source.snapshot.content, null, 2),
			"```",
			"",
		);
	}
	return lines.join("\n");
}

function buildTrace(
	artifacts: PublishedSolutionArtifact[],
	sources: Map<string, CurrentSolutionSource>,
): JsonObject {
	return {
		schema_version: 1,
		trace: {
			id: "TRC-SOLUTION-001",
			generated_at: new Date().toISOString(),
			derived_from: {
				solution_specs: [
					...new Set([...sources.values()].map((source) => source.specRef)),
				],
				solution_artifacts: artifacts.map((artifact) => artifact.artifact.id),
				design_debt_register: "intent/solution/design-debt-register.yaml",
			},
		},
		current_source_index: [...sources.values()].map((source) => ({
			source_ref: solutionSourceRef(source.specRef, source.sourceId),
			source_type: source.sourceType,
			spec_ref: source.specRef,
			revision: source.snapshot.revision,
			status: source.snapshot.status,
			current_artifact_ref: source.snapshot.artifact_id,
		})),
		provenance_paths: [...sources.values()].map((source) => ({
			solution_source_ref: `${solutionSourceRef(source.specRef, source.sourceId)}@${source.snapshot.revision}`,
			specification_inputs: artifacts
				.filter((artifact) =>
					source.artifactRefs.includes(artifact.artifact.id),
				)
				.flatMap((artifact) =>
					artifact.specification_handoff_baseline.source_revisions.map(
						(item) => `${item.source_ref}@${item.revision}`,
					),
				),
			artifact_chain: source.artifactRefs,
		})),
		impact_index: {
			by_source: [...sources.values()].map((source) => ({
				source_ref: `${solutionSourceRef(source.specRef, source.sourceId)}@${source.snapshot.revision}`,
				artifact_refs: source.artifactRefs,
				implementation_unit_refs: artifacts
					.filter((artifact) =>
						source.artifactRefs.includes(artifact.artifact.id),
					)
					.flatMap((artifact) =>
						artifact.implementation_work
							.filter((unit) =>
								unit.affected_records.some((ref) =>
									ref.startsWith(
										solutionSourceRef(source.specRef, source.sourceId),
									),
								),
							)
							.map((unit) => `${artifact.artifact.id}#${unit.id}`),
					),
				design_debt_refs: [],
			})),
			by_artifact: artifacts.map((artifact) => ({
				artifact_ref: artifact.artifact.id,
				affected_source_refs: artifact.spec_mutations.flatMap((mutation) =>
					mutation.source_changes.map(
						(change) =>
							`${solutionSourceRef(mutation.spec_ref, change.source_id)}@${change.resulting.revision}`,
					),
				),
				implementation_unit_refs: artifact.implementation_work.map(
					(unit) => `${artifact.artifact.id}#${unit.id}`,
				),
			})),
		},
		handoff_slices: artifacts.map((artifact) => ({
			artifact_ref: artifact.artifact.id,
			affected_solution_spec_revisions:
				artifact.handoff.affected_solution_spec_revisions,
			trace_refs: [artifact.handoff.trace_slice_ref],
		})),
	};
}

export class FileSolutionRepository implements SolutionRepository {
	private readonly formalRoot: string;

	constructor(
		readonly projectRoot: string,
		private readonly transaction: PublicationTransaction,
	) {
		this.formalRoot = path.join(projectRoot, "intent", "solution");
	}

	async loadContext(): Promise<JsonObject> {
		return this.transaction.withReadLock("solution", async () => {
			const specs: JsonObject[] = [];
			const visit = async (directory: string): Promise<void> => {
				let entries: import("node:fs").Dirent[];
				try {
					entries = await readdir(directory, { withFileTypes: true });
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
					throw error;
				}
				for (const entry of entries.sort((a, b) =>
					a.name.localeCompare(b.name),
				)) {
					const file = path.join(directory, entry.name);
					if (entry.isDirectory()) {
						if (entry.name !== "artifacts") await visit(file);
					} else if (entry.name.endsWith(".md")) {
						specs.push({
							path: path
								.relative(this.projectRoot, file)
								.split(path.sep)
								.join("/"),
							content: await readFile(file, "utf8"),
						});
					}
				}
			};
			await visit(this.formalRoot);
			const loadJsonSubset = async (
				name: string,
			): Promise<JsonValue | null> => {
				try {
					return JSON.parse(
						await readFile(path.join(this.formalRoot, name), "utf8"),
					) as JsonValue;
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
					throw error;
				}
			};
			return {
				solutionSpecs: specs,
				trace: await loadJsonSubset("trace.json"),
				designDebtRegister: await loadJsonSubset("design-debt-register.yaml"),
			};
		});
	}

	async publish(
		candidate: SolutionCandidate,
		context: SolutionPublicationContext,
	): Promise<PublishedSolutionResult> {
		const idempotencyKey = `${context.runId}:${candidate.confirmation?.content_digest}`;
		const committed = await this.transaction.getCommitted(
			"solution",
			idempotencyKey,
		);
		if (committed) {
			const artifactPath = committed.files.find((file) =>
				file.target.includes("/artifacts/"),
			)?.target;
			if (!artifactPath)
				throw new Error("Committed Solution Artifact is missing.");
			const artifact = JSON.parse(
				await readFile(path.join(this.projectRoot, artifactPath), "utf8"),
			) as PublishedSolutionArtifact;
			return {
				artifact: artifact as unknown as JsonObject,
				artifactPath,
				solutionSpecPaths: committed.files
					.map((file) => file.target)
					.filter((target) => target.endsWith(".md")),
				tracePath: "intent/solution/trace.json",
				handoff: artifact.handoff as unknown as JsonObject,
				lineage: context as unknown as JsonObject,
			};
		}
		const { artifacts, currentDigests } = await this.transaction.withReadLock(
			"solution",
			async () => ({
				artifacts: await this.loadArtifacts(),
				currentDigests: await this.currentDigests(),
			}),
		);
		const current = collectSources(artifacts);
		const issues = validateSolutionPublication(candidate, current);
		if (issues.length > 0) throw new SolutionSemanticError(issues);
		const publishedAt = new Date().toISOString();
		const id = this.nextArtifactId(artifacts, publishedAt);
		const artifact = publishedArtifact(candidate, id, publishedAt);
		const nextArtifacts = [...artifacts, artifact];
		const nextSources = collectSources(nextArtifacts);
		const artifactPath = `intent/solution/artifacts/${id}.yaml`;
		const specFiles = artifact.scope.affected_solution_specs.map((scope) => {
			const target = solutionSpecPath(scope.spec_ref);
			if (!target)
				throw new Error(`Invalid Solution spec ref: ${scope.spec_ref}`);
			return {
				target,
				content: renderSpec(
					scope.spec_ref,
					scope.resulting_revision,
					[...nextSources.values()].filter(
						(source) => source.specRef === scope.spec_ref,
					),
				),
				expectedCurrentDigest: currentDigests.get(target) ?? null,
			};
		});
		const tracePath = "intent/solution/trace.json";
		await this.transaction.commit({
			stageScope: "solution",
			idempotencyKey,
			files: [
				{
					target: artifactPath,
					content: `${JSON.stringify(artifact, null, 2)}\n`,
					immutable: true,
					expectedCurrentDigest: null,
				},
				...specFiles,
				{
					target: tracePath,
					content: `${JSON.stringify(buildTrace(nextArtifacts, nextSources), null, 2)}\n`,
					expectedCurrentDigest: currentDigests.get(tracePath) ?? null,
				},
			],
		});
		return {
			artifact: artifact as unknown as JsonObject,
			artifactPath,
			solutionSpecPaths: specFiles.map((file) => file.target),
			tracePath,
			handoff: artifact.handoff as unknown as JsonObject,
			lineage: context as unknown as JsonObject,
		};
	}

	async publishDesignDebt(
		input: JsonObject,
		context: SolutionPublicationContext,
	): Promise<JsonObject> {
		const target = "intent/solution/design-debt-register.yaml";
		const idempotencyKey = `${context.runId}:${sha256(input)}`;
		const requestedId = typeof input.id === "string" ? input.id : undefined;
		if (!requestedId || !/^DEBT(?:-[A-Z0-9]+)*-\d{3,}$/.test(requestedId))
			throw new Error("Design Debt requires a stable DEBT-...-NNN id.");
		const committed = await this.transaction.getCommitted(
			"solution-debt",
			idempotencyKey,
		);
		if (committed) {
			const register = JSON.parse(
				await readFile(path.join(this.projectRoot, target), "utf8"),
			) as JsonObject;
			const debt = (register.debts as JsonObject[] | undefined)?.find(
				(item) => item.id === requestedId,
			);
			if (!debt)
				throw new Error(`Committed Design Debt is missing: ${requestedId}`);
			const committedRevision =
				input.expected_revision === undefined
					? 1
					: Number(input.expected_revision) + 1;
			return {
				outcome: "design-debt",
				debtRef: `${requestedId}@${String(committedRevision)}`,
				registerPath: target,
			};
		}
		const snapshot = await this.transaction.withReadLock(
			"solution-debt",
			async () => {
				try {
					const content = await readFile(
						path.join(this.projectRoot, target),
						"utf8",
					);
					return {
						register: JSON.parse(content) as JsonObject,
						digest: sha256(content),
					};
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code === "ENOENT")
						return {
							register: {
								schema_version: 1,
								register: {
									id: "DBT-SOLUTION-001",
									kind: "design_debt_register",
								},
								debts: [],
							} as JsonObject,
							digest: null,
						};
					throw error;
				}
			},
		);
		const debts = Array.isArray(snapshot.register.debts)
			? (cloneJson(snapshot.register.debts) as JsonObject[])
			: [];
		const debt = cloneJson(input as JsonValue) as JsonObject;
		if (
			!debt.title ||
			!debt.summary ||
			![
				"technical_debt",
				"deferred_design",
				"specification_follow_up",
				"design_risk",
			].includes(String(debt.category))
		)
			throw new Error(
				"Design Debt requires title, summary, and a supported category.",
			);
		const priorityValues = ["critical", "high", "medium", "low"];
		if (
			!priorityValues.includes(String(debt.priority)) ||
			!priorityValues.includes(String(debt.severity))
		)
			throw new Error("Design Debt priority and severity are invalid.");
		if (!debt.source || !debt.impact || !debt.handling)
			throw new Error(
				"Design Debt requires source, impact, and handling boundaries.",
			);
		if (
			!["open", "accepted", "deferred", "resolved", "retired"].includes(
				String(debt.status ?? "open"),
			)
		)
			throw new Error("Design Debt status is invalid.");
		const now = new Date().toISOString();
		const existingIndex = requestedId
			? debts.findIndex((item) => item.id === requestedId)
			: -1;
		if (existingIndex < 0 && debt.expected_revision !== undefined)
			throw new Error(`Design Debt does not exist: ${requestedId}`);
		if (existingIndex >= 0) {
			const existing = debts[existingIndex];
			if (!existing) throw new Error("Design Debt register is inconsistent.");
			if (Number(debt.expected_revision) !== Number(existing.revision))
				throw new Error("Design Debt revision is stale.");
			delete debt.expected_revision;
			debt.id = requestedId as string;
			debt.revision = Number(existing.revision) + 1;
			debt.lifecycle = {
				...((existing.lifecycle as JsonObject | undefined) ?? {}),
				...((debt.lifecycle as JsonObject | undefined) ?? {}),
				updated_at: now,
			};
			debt.revision_history = [
				...(Array.isArray(existing.revision_history)
					? existing.revision_history
					: []),
				{
					revision: debt.revision,
					status: String(debt.status),
					changed_at: now,
					change_summary: String(debt.change_summary ?? "Design Debt updated."),
				},
			];
			delete debt.change_summary;
			debts[existingIndex] = debt;
		} else {
			debt.id = requestedId;
			debt.revision = 1;
			debt.status = debt.status ?? "open";
			debt.lifecycle = {
				...((debt.lifecycle as JsonObject | undefined) ?? {}),
				created_at: now,
				updated_at: now,
			};
			debt.revision_history = [
				{
					revision: 1,
					status: String(debt.status),
					changed_at: now,
					change_summary: String(debt.change_summary ?? "Design Debt created."),
				},
			];
			delete debt.change_summary;
			debts.push(debt);
		}
		const lifecycle = debt.lifecycle as JsonObject;
		if (debt.status === "resolved") lifecycle.resolved_at = now;
		if (debt.status === "retired") {
			if (!lifecycle.retirement_reason)
				throw new Error("Retired Design Debt requires retirement_reason.");
			lifecycle.retired_at = now;
		}
		const register = {
			...snapshot.register,
			schema_version: 1,
			register: {
				...((snapshot.register.register as JsonObject | undefined) ?? {}),
				id: "DBT-SOLUTION-001",
				kind: "design_debt_register",
				updated_at: now,
			},
			debts,
		} as JsonObject;
		await this.transaction.commit({
			stageScope: "solution-debt",
			idempotencyKey,
			files: [
				{
					target,
					content: `${JSON.stringify(register, null, 2)}\n`,
					expectedCurrentDigest: snapshot.digest,
				},
			],
		});
		return {
			outcome: "design-debt",
			debtRef: `${String(debt.id)}@${String(debt.revision)}`,
			registerPath: target,
		};
	}

	private async loadArtifacts(): Promise<PublishedSolutionArtifact[]> {
		const root = path.join(this.formalRoot, "artifacts");
		let files: string[];
		try {
			files = await readdir(root);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
			throw error;
		}
		return Promise.all(
			files
				.filter((file) => file.endsWith(".yaml"))
				.sort()
				.map(
					async (file) =>
						JSON.parse(
							await readFile(path.join(root, file), "utf8"),
						) as PublishedSolutionArtifact,
				),
		);
	}

	private async currentDigests(): Promise<Map<string, string>> {
		const result = new Map<string, string>();
		const visit = async (directory: string): Promise<void> => {
			let entries: import("node:fs").Dirent[];
			try {
				entries = await readdir(directory, { withFileTypes: true });
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
				throw error;
			}
			for (const entry of entries) {
				const file = path.join(directory, entry.name);
				if (entry.isDirectory()) await visit(file);
				else if (!file.includes(`${path.sep}artifacts${path.sep}`)) {
					const target = path
						.relative(this.projectRoot, file)
						.split(path.sep)
						.join("/");
					result.set(target, sha256(await readFile(file, "utf8")));
				}
			}
		};
		await visit(this.formalRoot);
		return result;
	}

	private nextArtifactId(
		artifacts: PublishedSolutionArtifact[],
		publishedAt: string,
	): string {
		const prefix = `ART-${publishedAt.slice(0, 10).replaceAll("-", "")}-`;
		const sequence =
			artifacts
				.map((artifact) => artifact.artifact.id)
				.filter((id) => id.startsWith(prefix))
				.map((id) => Number(id.slice(prefix.length)))
				.reduce((maximum, value) => Math.max(maximum, value), 0) + 1;
		return `${prefix}${String(sequence).padStart(3, "0")}`;
	}
}
