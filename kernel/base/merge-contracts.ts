import { createHash } from "node:crypto";

import { KernelError } from "../core/errors.ts";
import type {
	BaseMergeContract,
	BaseMergeContractSnapshot,
	JsonObject,
} from "../core/types.ts";

export const PROVISIONAL_ARTIFACT_COLLECTION_MERGE_CONTRACT =
	"kernel.base-merge/provisional-artifact-collection" as const;

function isObject(value: unknown): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

const provisionalArtifactCollection: BaseMergeContract = {
	ref: PROVISIONAL_ARTIFACT_COLLECTION_MERGE_CONTRACT,
	version: "1",
	merge({ current, artifacts }) {
		const existingEntries = isObject(current.document.entries)
			? current.document.entries
			: {};
		return {
			...structuredClone(current.document),
			entries: {
				...structuredClone(existingEntries),
				...Object.fromEntries(
					artifacts.map((artifact) => [
						artifact.id,
						{
							artifactRef: artifact.artifactRef,
							contentDigest: artifact.contentDigest,
							value: structuredClone(artifact.value),
						},
					]),
				),
			},
		};
	},
};

export function createDefaultBaseMergeContractRegistry(): ReadonlyMap<
	string,
	BaseMergeContract
> {
	return new Map([
		[provisionalArtifactCollection.ref, provisionalArtifactCollection],
	]);
}

export function snapshotBaseMergeContract(
	contract: BaseMergeContract,
): BaseMergeContractSnapshot {
	return {
		ref: contract.ref,
		version: contract.version,
		digest: createHash("sha256")
			.update(contract.merge.toString())
			.digest("hex"),
	};
}

export function validateBaseMergeContractSnapshot(
	contracts: ReadonlyMap<string, BaseMergeContract>,
	snapshot: BaseMergeContractSnapshot,
): BaseMergeContract {
	const contract = contracts.get(snapshot.ref);
	if (!contract) {
		throw new KernelError(
			"UNKNOWN_BASE_MERGE_CONTRACT",
			`Run Definition references unavailable Base merge contract ${snapshot.ref}`,
		);
	}
	const current = snapshotBaseMergeContract(contract);
	if (
		current.version !== snapshot.version ||
		current.digest !== snapshot.digest
	) {
		throw new KernelError(
			"BASE_MERGE_CONTRACT_MISMATCH",
			`Base merge contract ${snapshot.ref} no longer matches the Run Definition`,
		);
	}
	return contract;
}
