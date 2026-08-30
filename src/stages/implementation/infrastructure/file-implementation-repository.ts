import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
	cloneJson,
	type JsonObject,
	type JsonValue,
	type PublicationTransaction,
	sha256,
} from "#kernel/api";
import { ImplementationSemanticError } from "../application/executors.ts";
import type {
	CodeResult,
	ImplementationCandidate,
	ImplementationPublicationContext,
	ImplementationRepository,
	PublishedImplementationArtifact,
	PublishedImplementationResult,
} from "../domain/model.ts";
import { validateImplementationPublication } from "../domain/policies.ts";

function artifactId(
	artifacts: PublishedImplementationArtifact[],
	at: string,
): string {
	const prefix = `ART-${at.slice(0, 10).replaceAll("-", "")}-`;
	const next =
		artifacts
			.map((artifact) => artifact.artifact.id)
			.filter((id) => id.startsWith(prefix))
			.map((id) => Number(id.slice(prefix.length)))
			.reduce((maximum, value) => Math.max(maximum, value), 0) + 1;
	return `${prefix}${String(next).padStart(3, "0")}`;
}

function publishedArtifact(
	candidate: ImplementationCandidate,
	codeResult: CodeResult,
	id: string,
	at: string,
): PublishedImplementationArtifact {
	const body = cloneJson(
		candidate as unknown as JsonValue,
	) as unknown as ImplementationCandidate;
	return {
		...body,
		artifact: {
			id,
			kind: "implementation_artifact",
			status: "published",
			published_at: at,
		},
		code_result: cloneJson(
			codeResult as unknown as JsonValue,
		) as unknown as CodeResult,
		handoff: {
			implementation_artifact_ref: id,
			trace_slice_ref: `intent/implementation/trace.json#${id}`,
		},
	};
}

function buildTrace(
	artifacts: PublishedImplementationArtifact[],
	feedback: JsonObject[],
): JsonObject {
	return {
		schema_version: 1,
		trace: {
			id: "TRC-IMPLEMENTATION-001",
			generated_at: new Date().toISOString(),
			derived_from: {
				implementation_artifacts: artifacts.map(
					(artifact) => artifact.artifact.id,
				),
				implementation_feedback: feedback.map((item) =>
					String((item.feedback as JsonObject)?.id ?? ""),
				),
			},
		},
		solution_to_implementation: artifacts.map((artifact) => ({
			solution_artifact_ref:
				artifact.solution_handoff_baseline.solution_artifact_ref,
			solution_spec_refs:
				artifact.solution_handoff_baseline.affected_solution_spec_revisions.map(
					(item) => `${item.spec_ref}@${item.revision}`,
				),
			implementation_work_refs: artifact.implementation_work.map(
				(unit) => `${artifact.artifact.id}#${unit.id}`,
			),
		})),
		work_to_code: artifacts.flatMap((artifact) =>
			artifact.implementation_work.map((unit) => ({
				implementation_work_ref: `${artifact.artifact.id}#${unit.id}`,
				code_locations: unit.changed_locations.map((location) => location.path),
				verification_refs: unit.verification_refs.map(
					(ref) => `${artifact.artifact.id}#${ref}`,
				),
			})),
		),
		artifact_to_code_result: artifacts.map((artifact) => ({
			implementation_artifact_ref: artifact.artifact.id,
			code_baseline_ref: artifact.code_baseline.reference,
			code_result_ref: artifact.code_result.reference,
		})),
		feedback_links: feedback.map((item) => ({
			feedback_ref: `${String((item.feedback as JsonObject)?.id)}@${String((item.feedback as JsonObject)?.revision ?? 1)}`,
			solution_artifact_ref:
				(item.source as JsonObject)?.solution_artifact_ref ?? null,
			implementation_work_refs:
				(item.source as JsonObject)?.implementation_work_refs ?? [],
			resolution_ref:
				(item.resolution as JsonObject)?.resulting_solution_artifact_ref ??
				null,
		})),
		handoff_slices: artifacts.map((artifact) => ({
			implementation_artifact_ref: artifact.artifact.id,
			trace_refs: [artifact.handoff.trace_slice_ref],
		})),
	};
}

export class FileImplementationRepository implements ImplementationRepository {
	private readonly formalRoot: string;

	constructor(
		readonly projectRoot: string,
		private readonly transaction: PublicationTransaction,
	) {
		this.formalRoot = path.join(projectRoot, "intent", "implementation");
	}

	async publish(
		candidate: ImplementationCandidate,
		codeResult: CodeResult,
		context: ImplementationPublicationContext,
	): Promise<PublishedImplementationResult> {
		const idempotencyKey = `${context.runId}:${candidate.confirmation?.content_digest}:${codeResult.reference}`;
		const committed = await this.transaction.getCommitted(
			"implementation",
			idempotencyKey,
		);
		if (committed) {
			const artifactPath = committed.files.find((file) =>
				file.target.includes("/artifacts/"),
			)?.target;
			if (!artifactPath)
				throw new Error("Committed Implementation Artifact is missing.");
			const artifact = JSON.parse(
				await readFile(path.join(this.projectRoot, artifactPath), "utf8"),
			) as PublishedImplementationArtifact;
			return {
				artifact: artifact as unknown as JsonObject,
				artifactPath,
				tracePath: "intent/implementation/trace.json",
				handoff: artifact.handoff as unknown as JsonObject,
				lineage: context as unknown as JsonObject,
			};
		}
		const snapshot = await this.transaction.withReadLock(
			"implementation",
			async () => ({
				artifacts: await this.loadArtifacts(),
				feedback: await this.loadFeedback(),
				traceDigest: await this.fileDigest("trace.json"),
			}),
		);
		const issues = validateImplementationPublication(candidate, codeResult);
		if (issues.length > 0) throw new ImplementationSemanticError(issues);
		const at = new Date().toISOString();
		const id = artifactId(snapshot.artifacts, at);
		const artifact = publishedArtifact(candidate, codeResult, id, at);
		const nextArtifacts = [...snapshot.artifacts, artifact];
		const artifactPath = `intent/implementation/artifacts/${id}.yaml`;
		const tracePath = "intent/implementation/trace.json";
		await this.transaction.commit({
			stageScope: "implementation",
			idempotencyKey,
			files: [
				{
					target: artifactPath,
					content: `${JSON.stringify(artifact, null, 2)}\n`,
					immutable: true,
					expectedCurrentDigest: null,
				},
				{
					target: tracePath,
					content: `${JSON.stringify(buildTrace(nextArtifacts, snapshot.feedback), null, 2)}\n`,
					expectedCurrentDigest: snapshot.traceDigest,
				},
			],
		});
		return {
			artifact: artifact as unknown as JsonObject,
			artifactPath,
			tracePath,
			handoff: artifact.handoff as unknown as JsonObject,
			lineage: context as unknown as JsonObject,
		};
	}

	async publishFeedback(
		input: JsonObject,
		context: ImplementationPublicationContext,
	): Promise<JsonObject> {
		const idempotencyKey = `${context.runId}:${sha256(input)}`;
		const committed = await this.transaction.getCommitted(
			"implementation-feedback",
			idempotencyKey,
		);
		if (committed) {
			const target = committed.files[0]?.target;
			if (!target)
				throw new Error("Committed Implementation Feedback is missing.");
			const feedback = JSON.parse(
				await readFile(path.join(this.projectRoot, target), "utf8"),
			) as JsonObject;
			const record = feedback.feedback as JsonObject;
			return {
				outcome: "feedback",
				feedbackRef: `${String(record.id)}@${String(record.revision)}`,
				feedbackPath: target,
			};
		}
		const feedbackItems = await this.transaction.withReadLock(
			"implementation-feedback",
			() => this.loadFeedback(),
		);
		const now = new Date().toISOString();
		const next = feedbackItems.length + 1;
		const id = `FBK-${String(next).padStart(3, "0")}`;
		const feedback = cloneJson(input as JsonValue) as JsonObject;
		feedback.schema_version = 1;
		feedback.feedback = {
			...((feedback.feedback as JsonObject | undefined) ?? {}),
			id,
			kind: "implementation_feedback",
			revision: 1,
			status: "open",
			created_at: now,
			updated_at: now,
		};
		const target = `intent/implementation/feedback/${id}.yaml`;
		await this.transaction.commit({
			stageScope: "implementation-feedback",
			idempotencyKey,
			files: [
				{
					target,
					content: `${JSON.stringify(feedback, null, 2)}\n`,
					immutable: true,
					expectedCurrentDigest: null,
				},
			],
		});
		return {
			outcome: "feedback",
			feedbackRef: `${id}@1`,
			feedbackPath: target,
		};
	}

	private async loadArtifacts(): Promise<PublishedImplementationArtifact[]> {
		return this.loadDirectory<PublishedImplementationArtifact>("artifacts");
	}

	private async loadFeedback(): Promise<JsonObject[]> {
		return this.loadDirectory<JsonObject>("feedback");
	}

	private async loadDirectory<T>(directory: string): Promise<T[]> {
		const root = path.join(this.formalRoot, directory);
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
						JSON.parse(await readFile(path.join(root, file), "utf8")) as T,
				),
		);
	}

	private async fileDigest(relative: string): Promise<string | null> {
		try {
			return sha256(
				await readFile(path.join(this.formalRoot, relative), "utf8"),
			);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
			throw error;
		}
	}
}
