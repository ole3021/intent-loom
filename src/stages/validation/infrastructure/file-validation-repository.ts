import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
	cloneJson,
	type JsonObject,
	type JsonValue,
	type PublicationTransaction,
	sha256,
} from "#kernel/api";
import { ValidationSemanticError } from "../application/executors.ts";
import type {
	PublishedValidationArtifact,
	PublishedValidationResult,
	ValidationCandidate,
	ValidationPublicationContext,
	ValidationRepository,
} from "../domain/model.ts";
import { validateValidationPublication } from "../domain/policies.ts";

function artifactId(
	artifacts: PublishedValidationArtifact[],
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
	candidate: ValidationCandidate,
	id: string,
	at: string,
): PublishedValidationArtifact {
	const body = cloneJson(
		candidate as unknown as JsonValue,
	) as unknown as ValidationCandidate;
	return {
		...body,
		artifact: {
			id,
			kind: "validation_artifact",
			status: "published",
			published_at: at,
		},
		handoff: {
			validation_artifact_ref: id,
			trace_slice_ref: `intent/validation/trace.json#${id}`,
		},
	};
}

function buildTrace(
	artifacts: PublishedValidationArtifact[],
	feedback: JsonObject[],
): JsonObject {
	return {
		schema_version: 1,
		trace: {
			id: "TRC-VALIDATION-001",
			generated_at: new Date().toISOString(),
			derived_from: {
				validation_artifacts: artifacts.map((artifact) => artifact.artifact.id),
				validation_feedback: feedback.map((item) =>
					String((item.feedback as JsonObject)?.id ?? ""),
				),
			},
		},
		implementation_to_validation: artifacts.map((artifact) => ({
			implementation_artifact_ref:
				artifact.implementation_handoff_baseline.implementation_artifact_ref,
			implementation_trace_slice_ref:
				artifact.implementation_handoff_baseline.trace_slice_ref,
			code_result_ref: artifact.implementation_handoff_baseline.code_result_ref,
			validation_artifact_ref: artifact.artifact.id,
		})),
		basis_to_result: artifacts.flatMap((artifact) =>
			artifact.validation_results.map((result) => ({
				validation_result_ref: `${artifact.artifact.id}#${result.id}`,
				basis_refs: result.basis_refs,
				implementation_work_refs: result.implementation_work_refs,
				evidence_refs: result.evidence_refs,
			})),
		),
		feedback_links: feedback.map((item) => ({
			feedback_ref: `${String((item.feedback as JsonObject)?.id)}@${String((item.feedback as JsonObject)?.revision ?? 1)}`,
			target_stage: (item.feedback as JsonObject)?.target_stage ?? null,
			implementation_artifact_ref:
				(item.source as JsonObject)?.implementation_artifact_ref ?? null,
			code_result_ref: (item.source as JsonObject)?.code_result_ref ?? null,
			basis_refs: (item.source as JsonObject)?.validation_basis_refs ?? [],
			resolution_ref: null,
		})),
		handoff_slices: artifacts.map((artifact) => ({
			validation_artifact_ref: artifact.artifact.id,
			trace_refs: artifact.validation_results.map(
				(result) => `${artifact.artifact.id}#${result.id}`,
			),
		})),
	};
}

export class FileValidationRepository implements ValidationRepository {
	private readonly formalRoot: string;
	constructor(
		readonly projectRoot: string,
		private readonly transaction: PublicationTransaction,
	) {
		this.formalRoot = path.join(projectRoot, "intent", "validation");
	}

	async publish(
		candidate: ValidationCandidate,
		context: ValidationPublicationContext,
	): Promise<PublishedValidationResult> {
		const idempotencyKey = `${context.runId}:${candidate.confirmation?.content_digest}`;
		const committed = await this.transaction.getCommitted(
			"validation",
			idempotencyKey,
		);
		if (committed) {
			const artifactPath = committed.files.find((file) =>
				file.target.includes("/artifacts/"),
			)?.target;
			if (!artifactPath)
				throw new Error("Committed Validation Artifact is missing.");
			const artifact = JSON.parse(
				await readFile(path.join(this.projectRoot, artifactPath), "utf8"),
			) as PublishedValidationArtifact;
			return {
				artifact: artifact as unknown as JsonObject,
				artifactPath,
				tracePath: "intent/validation/trace.json",
				handoff: artifact.handoff as unknown as JsonObject,
				lineage: context as unknown as JsonObject,
			};
		}
		const snapshot = await this.transaction.withReadLock(
			"validation",
			async () => ({
				artifacts:
					await this.loadDirectory<PublishedValidationArtifact>("artifacts"),
				feedback: await this.loadDirectory<JsonObject>("feedback"),
				traceDigest: await this.fileDigest("trace.json"),
			}),
		);
		const issues = validateValidationPublication(candidate);
		if (issues.length > 0) throw new ValidationSemanticError(issues);
		const at = new Date().toISOString();
		const id = artifactId(snapshot.artifacts, at);
		const artifact = publishedArtifact(candidate, id, at);
		const artifactPath = `intent/validation/artifacts/${id}.yaml`;
		const tracePath = "intent/validation/trace.json";
		await this.transaction.commit({
			stageScope: "validation",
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
					content: `${JSON.stringify(buildTrace([...snapshot.artifacts, artifact], snapshot.feedback), null, 2)}\n`,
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
		context: ValidationPublicationContext,
	): Promise<JsonObject> {
		const idempotencyKey = `${context.runId}:${sha256(input)}`;
		const committed = await this.transaction.getCommitted(
			"validation-feedback",
			idempotencyKey,
		);
		if (committed) {
			const target = committed.files[0]?.target;
			if (!target) throw new Error("Committed Validation Feedback is missing.");
			const feedback = JSON.parse(
				await readFile(path.join(this.projectRoot, target), "utf8"),
			) as JsonObject;
			const record = feedback.feedback as JsonObject;
			return {
				outcome: "feedback",
				feedbackRef: `${String(record.id)}@${String(record.revision)}`,
				feedbackPath: target,
				targetStage: String(record.target_stage),
			};
		}
		const feedbackItems = await this.transaction.withReadLock(
			"validation-feedback",
			() => this.loadDirectory<JsonObject>("feedback"),
		);
		const feedback = cloneJson(input as JsonValue) as JsonObject;
		const targetStage = (feedback.feedback as JsonObject | undefined)
			?.target_stage;
		if (targetStage !== "implementation" && targetStage !== "solution") {
			throw new Error(
				"Validation Feedback target_stage must be implementation or solution.",
			);
		}
		const now = new Date().toISOString();
		const id = `FBK-${String(feedbackItems.length + 1).padStart(3, "0")}`;
		feedback.schema_version = 1;
		feedback.feedback = {
			...((feedback.feedback as JsonObject | undefined) ?? {}),
			id,
			kind: "validation_feedback",
			revision: 1,
			status: "open",
			created_at: now,
			updated_at: now,
		};
		const target = `intent/validation/feedback/${id}.yaml`;
		await this.transaction.commit({
			stageScope: "validation-feedback",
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
			targetStage,
		};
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
