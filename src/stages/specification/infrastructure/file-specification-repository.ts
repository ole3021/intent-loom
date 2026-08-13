import { mkdir, open, readdir, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { cloneJson, type JsonObject, type JsonValue } from "#kernel/api";
import { SpecificationSemanticError } from "../application/executors.ts";
import type {
	CurrentSource,
	PublicationContext,
	PublishedSpecificationResult,
	SpecificationCandidate,
	SpecificationRepository,
	SpecificationTrace,
} from "../domain/model.ts";
import { validatePublication } from "../domain/policies.ts";

interface PublicationPlan {
	files: Array<{ staged: string; target: string }>;
}

async function writeDurable(file: string, content: string): Promise<void> {
	await mkdir(path.dirname(file), { recursive: true });
	const handle = await open(file, "w", 0o600);
	try {
		await handle.writeFile(content, "utf8");
		await handle.sync();
	} finally {
		await handle.close();
	}
}

async function exists(file: string): Promise<boolean> {
	try {
		await readFile(file);
		return true;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
		throw error;
	}
}

function publishedArtifact(
	candidate: SpecificationCandidate,
	id: string,
	publishedAt: string,
): SpecificationCandidate {
	const artifact = cloneJson(
		candidate as unknown as JsonValue,
	) as unknown as SpecificationCandidate;
	artifact.artifact = {
		id,
		kind: "specification_artifact",
		status: "published",
		published_at: publishedAt,
	};
	delete artifact.workflow;
	for (const mutation of artifact.domain_mutations) {
		for (const change of mutation.source_changes)
			change.resulting.artifact_id = id;
	}
	return artifact;
}

function collectSources(
	artifacts: SpecificationCandidate[],
): Map<string, CurrentSource> {
	const sources = new Map<string, CurrentSource>();
	for (const artifact of artifacts.sort((a, b) =>
		(a.artifact.published_at ?? "").localeCompare(
			b.artifact.published_at ?? "",
		),
	)) {
		for (const mutation of artifact.domain_mutations) {
			for (const change of mutation.source_changes) {
				const previous = sources.get(change.source_id);
				sources.set(change.source_id, {
					domain: mutation.domain,
					sourceType: change.source_type,
					sourceId: change.source_id,
					snapshot: cloneJson(
						change.resulting as unknown as JsonValue,
					) as unknown as CurrentSource["snapshot"],
					artifactIds: [
						...(previous?.artifactIds ?? []),
						...(artifact.artifact.id ? [artifact.artifact.id] : []),
					],
				});
			}
		}
	}
	return sources;
}

function title(value: string): string {
	return value
		.split("_")
		.map((part) => part[0]?.toUpperCase() + part.slice(1))
		.join(" ");
}

function renderDomain(domain: string, sources: CurrentSource[]): string {
	const lines = [
		`# ${domain}`,
		"",
		`Domain ID: \`${domain}\``,
		"",
		"This document is generated from current published Specification Sources.",
		"",
	];
	for (const sourceType of [
		"business_object",
		"requirement",
		"acceptance_criterion",
		"cross_domain_relation",
	] as const) {
		lines.push(`## ${title(sourceType)}`, "");
		for (const source of sources.filter(
			(item) => item.sourceType === sourceType,
		)) {
			lines.push(
				`### ${source.sourceId}`,
				"",
				`- Revision: ${source.snapshot.revision}`,
				`- Status: ${source.snapshot.status}`,
				`- Artifact: ${source.snapshot.artifact_id ?? "unassigned"}`,
			);
			if (source.snapshot.retirement_reason)
				lines.push(`- Retirement reason: ${source.snapshot.retirement_reason}`);
			lines.push(
				"",
				"```json",
				JSON.stringify(source.snapshot.content, null, 2),
				"```",
				"",
			);
		}
	}
	return `${lines.join("\n")}\n`;
}

function buildTrace(
	sources: Map<string, CurrentSource>,
	artifacts: SpecificationCandidate[],
): SpecificationTrace {
	const byDomain = new Map<string, CurrentSource[]>();
	for (const source of sources.values()) {
		const values = byDomain.get(source.domain) ?? [];
		values.push(source);
		byDomain.set(source.domain, values);
	}
	const domains = [...byDomain.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([domain, values]) => ({
			id: domain,
			spec_path: `intent/specification/domains/${domain}.md`,
			sources: values
				.sort((a, b) => a.sourceId.localeCompare(b.sourceId))
				.map((source) => ({
					id: source.sourceId,
					source_type: source.sourceType,
					revision: source.snapshot.revision,
					status: source.snapshot.status,
					artifact_ids: source.artifactIds,
				})),
		}));
	const groups = new Map<string, JsonObject>();
	for (const source of sources.values()) {
		if (source.sourceType !== "cross_domain_relation") continue;
		const related = source.snapshot.content.related_xd_ids;
		if (!Array.isArray(related)) continue;
		const members = [
			source.sourceId,
			...related.filter((id): id is string => typeof id === "string"),
		].sort();
		const key = members.join("|");
		if (groups.has(key)) continue;
		const memberSources = members
			.map((id) => sources.get(id))
			.filter((item): item is CurrentSource => Boolean(item));
		groups.set(key, {
			member_xd_ids: members,
			participating_domain_ids: [
				...new Set(memberSources.map((item) => item.domain)),
			].sort(),
			relation_type: source.snapshot.content.relation_type ?? "dependency",
			business_objectives_by_xd_id: Object.fromEntries(
				memberSources.map((item) => [
					item.sourceId,
					item.snapshot.content.business_objective ?? "",
				]),
			) as JsonObject,
			status:
				memberSources.length === members.length &&
				memberSources.every((item) => item.snapshot.status === "active")
					? "active"
					: "inactive",
		});
	}
	return {
		schema_version: 1,
		domains: domains as unknown as JsonValue[],
		cross_domain_xd_groups: [...groups.values()],
		artifacts: artifacts
			.filter((artifact) => artifact.artifact.id)
			.map((artifact) => ({
				id: artifact.artifact.id,
				path: `intent/specification/artifacts/${artifact.artifact.id}.yaml`,
			})) as JsonValue[],
	};
}

export class FileSpecificationRepository implements SpecificationRepository {
	private readonly formalRoot: string;
	private readonly transactionRoot: string;
	private readonly lockPath: string;

	constructor(readonly projectRoot: string) {
		this.formalRoot = path.join(projectRoot, "intent", "specification");
		this.transactionRoot = path.join(
			projectRoot,
			".intent-loom",
			"store",
			"v1",
			"transactions",
			"specification",
		);
		this.lockPath = path.join(
			projectRoot,
			".intent-loom",
			"store",
			"v1",
			"locks",
			"specification.publish.lock",
		);
	}

	async publish(
		candidate: SpecificationCandidate,
		context: PublicationContext,
	): Promise<PublishedSpecificationResult> {
		await mkdir(path.dirname(this.lockPath), { recursive: true });
		try {
			await mkdir(this.lockPath, { recursive: false });
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "EEXIST")
				throw new Error("Specification publication is busy.");
			throw error;
		}
		try {
			await this.recoverTransactions();
			const artifacts = await this.loadArtifacts();
			const current = collectSources(artifacts);
			const issues = validatePublication(candidate, current);
			if (issues.length > 0) throw new SpecificationSemanticError(issues);
			const publishedAt = new Date().toISOString();
			const artifactId = this.nextArtifactId(artifacts, publishedAt);
			const published = publishedArtifact(candidate, artifactId, publishedAt);
			const nextArtifacts = [...artifacts, published];
			const nextSources = collectSources(nextArtifacts);
			const affectedDomains = [
				...new Set(published.domain_mutations.map((item) => item.domain)),
			].sort();
			const trace = buildTrace(nextSources, nextArtifacts);
			const outputs = new Map<string, string>();
			const artifactPath = `intent/specification/artifacts/${artifactId}.yaml`;
			outputs.set(artifactPath, `${JSON.stringify(published, null, 2)}\n`);
			for (const domain of affectedDomains) {
				outputs.set(
					`intent/specification/domains/${domain}.md`,
					renderDomain(
						domain,
						[...nextSources.values()].filter(
							(source) => source.domain === domain,
						),
					),
				);
			}
			outputs.set(
				"intent/specification/trace.json",
				`${JSON.stringify(trace, null, 2)}\n`,
			);
			await this.commitOutputs(outputs);
			return {
				artifact: published as unknown as JsonObject,
				artifactPath,
				domainSpecPaths: affectedDomains.map(
					(domain) => `intent/specification/domains/${domain}.md`,
				),
				tracePath: "intent/specification/trace.json",
				lineage: {
					runId: context.runId,
					stageId: context.stageId,
					definitionDigest: context.definitionDigest,
				},
			};
		} finally {
			await rm(this.lockPath, { recursive: true, force: true });
		}
	}

	private async loadArtifacts(): Promise<SpecificationCandidate[]> {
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
						) as SpecificationCandidate,
				),
		);
	}

	private nextArtifactId(
		artifacts: SpecificationCandidate[],
		publishedAt: string,
	): string {
		const date = publishedAt.slice(0, 10).replaceAll("-", "");
		const prefix = `SPEC-ART-${date}-`;
		const sequence =
			artifacts
				.map((artifact) => artifact.artifact.id)
				.filter((id): id is string => Boolean(id?.startsWith(prefix)))
				.map((id) => Number(id.slice(prefix.length)))
				.reduce((maximum, value) => Math.max(maximum, value), 0) + 1;
		return `${prefix}${String(sequence).padStart(3, "0")}`;
	}

	private async commitOutputs(outputs: Map<string, string>): Promise<void> {
		const transactionId = crypto.randomUUID();
		const transaction = path.join(this.transactionRoot, transactionId);
		const plan: PublicationPlan = { files: [] };
		let index = 0;
		for (const [target, content] of outputs) {
			const staged = `files/${String(index).padStart(4, "0")}`;
			await writeDurable(path.join(transaction, staged), content);
			plan.files.push({ staged, target });
			index += 1;
		}
		await writeDurable(
			path.join(transaction, "plan.json"),
			`${JSON.stringify(plan, null, 2)}\n`,
		);
		await this.applyTransaction(transaction, plan);
		await rm(transaction, { recursive: true, force: true });
	}

	private async recoverTransactions(): Promise<void> {
		let directories: string[];
		try {
			directories = await readdir(this.transactionRoot);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
			throw error;
		}
		for (const directory of directories.sort()) {
			const root = path.join(this.transactionRoot, directory);
			const planFile = path.join(root, "plan.json");
			if (!(await exists(planFile))) continue;
			const plan = JSON.parse(
				await readFile(planFile, "utf8"),
			) as PublicationPlan;
			await this.applyTransaction(root, plan);
			await rm(root, { recursive: true, force: true });
		}
	}

	private async applyTransaction(
		root: string,
		plan: PublicationPlan,
	): Promise<void> {
		for (const file of plan.files) {
			if (
				path.isAbsolute(file.target) ||
				file.target.split(path.sep).includes("..")
			) {
				throw new Error(`Unsafe publication target: ${file.target}`);
			}
			const staged = path.join(root, file.staged);
			const target = path.join(this.projectRoot, file.target);
			if (!(await exists(staged))) {
				if (await exists(target)) continue;
				throw new Error(`Missing transaction file: ${staged}`);
			}
			await mkdir(path.dirname(target), { recursive: true });
			await rename(staged, target);
		}
	}
}

export class InMemorySpecificationRepository
	implements SpecificationRepository
{
	readonly published: SpecificationCandidate[] = [];

	async publish(
		candidate: SpecificationCandidate,
		context: PublicationContext,
	): Promise<PublishedSpecificationResult> {
		const issues = validatePublication(
			candidate,
			collectSources(this.published),
		);
		if (issues.length > 0) throw new SpecificationSemanticError(issues);
		const publishedAt = new Date().toISOString();
		const id = `SPEC-ART-${publishedAt.slice(0, 10).replaceAll("-", "")}-${String(this.published.length + 1).padStart(3, "0")}`;
		const artifact = publishedArtifact(candidate, id, publishedAt);
		this.published.push(artifact);
		return {
			artifact: artifact as unknown as JsonObject,
			artifactPath: `intent/specification/artifacts/${id}.yaml`,
			domainSpecPaths: artifact.domain_mutations.map(
				(item) => `intent/specification/domains/${item.domain}.md`,
			),
			tracePath: "intent/specification/trace.json",
			lineage: context as unknown as JsonObject,
		};
	}
}
