import { createAuthoredDocumentRuntime } from "../../../../kernel/artifacts/authored-document-runtime.ts";
import { KernelError } from "../../../../kernel/core/errors.ts";
import type {
	BaseMergeContract,
	JsonObject,
} from "../../../../kernel/core/types.ts";
import {
	SPECIFICATION_ARTIFACT_CONTRACT_ID,
	type SpecificationArtifact,
	type SpecificationImpact,
	specificationArtifactSchema,
} from "../../../../workflows/stages/specification/contracts/specification-artifact.schema.ts";
import {
	type SpecificationBase,
	type SpecificationItem,
	type SpecificationRecordGovernance,
	specificationBaseSchema,
} from "../../../../workflows/stages/specification/contracts/specification-base.schema.ts";

export class SpecificationMaterializationError extends KernelError {
	constructor(code: string, message: string) {
		super(code, message);
		this.name = "SpecificationMaterializationError";
	}
}

function assertUnique(ids: string[], label: string): void {
	const seen = new Set<string>();
	for (const id of ids) {
		if (seen.has(id)) {
			throw new SpecificationMaterializationError(
				"SPECIFICATION_DUPLICATE_ID",
				`${label} contains duplicate ID ${id}`,
			);
		}
		seen.add(id);
	}
}

function assertRefs(
	refs: string[],
	available: ReadonlySet<string>,
	label: string,
): void {
	for (const ref of refs) {
		if (!available.has(ref)) {
			throw new SpecificationMaterializationError(
				"SPECIFICATION_UNRESOLVED_REFERENCE",
				`${label} references unknown ID ${ref}`,
			);
		}
	}
}

function itemIndex(base: SpecificationBase): Map<string, SpecificationItem> {
	return new Map(
		base.concepts.flatMap((concept) =>
			concept.items.map((item) => [item.id, item] as const),
		),
	);
}

/** Enforces identity and reference rules that JSON Schema cannot express. */
export function assertSpecificationBaseIntegrity(
	base: SpecificationBase,
): void {
	assertUnique(
		base.metadata.sources.map(({ id }) => id),
		"Specification Base sources",
	);
	assertUnique(
		base.metadata.decisions.map(({ id }) => id),
		"Specification Base decisions",
	);
	assertUnique(
		base.metadata.assumptions.map(({ id }) => id),
		"Specification Base assumptions",
	);
	assertUnique(
		base.concepts.map(({ id }) => id),
		"Specification Base concepts",
	);

	const sourceIds = new Set(base.metadata.sources.map(({ id }) => id));
	const decisionIds = new Set(base.metadata.decisions.map(({ id }) => id));
	const assumptionIds = new Set(base.metadata.assumptions.map(({ id }) => id));
	const allItems = base.concepts.flatMap(({ items }) => items);
	assertUnique(
		allItems.map(({ id }) => id),
		"Specification Base items",
	);
	const itemIds = new Set(allItems.map(({ id }) => id));

	for (const decision of base.metadata.decisions) {
		assertRefs(decision.sourceRefs, sourceIds, `Decision ${decision.id}`);
	}
	for (const assumption of base.metadata.assumptions) {
		assertRefs(assumption.sourceRefs, sourceIds, `Assumption ${assumption.id}`);
	}
	for (const concept of base.concepts) {
		assertRefs(concept.sourceRefs, sourceIds, `Concept ${concept.id}`);
		for (const item of concept.items) {
			assertRefs(item.sourceRefs, sourceIds, `Item ${item.id}`);
			assertRefs(item.decisionRefs, decisionIds, `Item ${item.id}`);
			assertRefs(item.assumptionRefs, assumptionIds, `Item ${item.id}`);
			assertRefs(
				item.relations.map(({ itemRef }) => itemRef),
				itemIds,
				`Item ${item.id} relations`,
			);
		}
	}
}

function assertImpact(
	impact: SpecificationImpact,
	available: {
		intentInputs: ReadonlySet<string>;
		sources: ReadonlySet<string>;
		decisions: ReadonlySet<string>;
		assumptions: ReadonlySet<string>;
		items: ReadonlySet<string>;
	},
	label: string,
): void {
	assertRefs(impact.intentInputRefs, available.intentInputs, `${label} intent`);
	assertRefs(impact.sourceRefs, available.sources, `${label} sources`);
	assertRefs(impact.decisionRefs, available.decisions, `${label} decisions`);
	assertRefs(
		impact.assumptionRefs,
		available.assumptions,
		`${label} assumptions`,
	);
	assertRefs(
		impact.impactedItemRefs,
		available.items,
		`${label} impacted items`,
	);
}

function withGovernance<T extends object>(
	record: T,
	artifactId: string,
): T & { governance: SpecificationRecordGovernance } {
	return {
		...structuredClone(record),
		governance: {
			introducedByArtifact: artifactId,
			lastModifiedByArtifact: artifactId,
		},
	};
}

function emptySpecificationBase(): SpecificationBase {
	return {
		schemaVersion: "intent-loom.specification-base/v1",
		governance: {
			lastArtifactId: null,
			materializerVersion: "1",
		},
		concepts: [],
		metadata: {
			sources: [],
			decisions: [],
			assumptions: [],
		},
	};
}

/**
 * Applies one schema-valid incremental Artifact to exactly the Base version it
 * names and returns a new, fully validated persistent Specification Base.
 */
function materializeValidatedSpecificationArtifact(
	baseInput: SpecificationBase,
	artifactInput: SpecificationArtifact,
): SpecificationBase {
	const base = structuredClone(baseInput);
	const artifact = structuredClone(artifactInput);
	assertSpecificationBaseIntegrity(base);
	assertUnique(
		artifact.intentInputs.map(({ id }) => id),
		"Artifact intent inputs",
	);
	assertUnique(
		artifact.conceptChanges.map(({ conceptId }) => conceptId),
		"Artifact concept changes",
	);
	assertUnique(
		artifact.metadata.sources.map(({ id }) => id),
		"Artifact sources",
	);
	assertUnique(
		artifact.metadata.decisions.map(({ id }) => id),
		"Artifact decisions",
	);
	assertUnique(
		artifact.metadata.assumptions.map(({ id }) => id),
		"Artifact assumptions",
	);

	const existingSourceIds = new Set(base.metadata.sources.map(({ id }) => id));
	const existingDecisionIds = new Set(
		base.metadata.decisions.map(({ id }) => id),
	);
	const existingAssumptionIds = new Set(
		base.metadata.assumptions.map(({ id }) => id),
	);
	for (const source of artifact.metadata.sources) {
		if (existingSourceIds.has(source.id)) {
			throw new SpecificationMaterializationError(
				"SPECIFICATION_DUPLICATE_ID",
				`Artifact cannot redefine source ${source.id}`,
			);
		}
	}
	for (const decision of artifact.metadata.decisions) {
		if (existingDecisionIds.has(decision.id)) {
			throw new SpecificationMaterializationError(
				"SPECIFICATION_DUPLICATE_ID",
				`Artifact cannot redefine decision ${decision.id}`,
			);
		}
	}
	for (const assumption of artifact.metadata.assumptions) {
		if (existingAssumptionIds.has(assumption.id)) {
			throw new SpecificationMaterializationError(
				"SPECIFICATION_DUPLICATE_ID",
				`Artifact cannot redefine assumption ${assumption.id}`,
			);
		}
	}

	base.metadata.sources.push(
		...artifact.metadata.sources.map((source) =>
			withGovernance(source, artifact.artifactId),
		),
	);
	base.metadata.decisions.push(
		...artifact.metadata.decisions.map((decision) =>
			withGovernance(decision, artifact.artifactId),
		),
	);
	base.metadata.assumptions.push(
		...artifact.metadata.assumptions.map((assumption) =>
			withGovernance(assumption, artifact.artifactId),
		),
	);

	const sourceIds = new Set(base.metadata.sources.map(({ id }) => id));
	const decisionIds = new Set(base.metadata.decisions.map(({ id }) => id));
	const assumptionIds = new Set(base.metadata.assumptions.map(({ id }) => id));
	const intentInputIds = new Set(artifact.intentInputs.map(({ id }) => id));
	for (const input of artifact.intentInputs) {
		assertRefs(input.sourceRefs, sourceIds, `Intent input ${input.id}`);
	}
	for (const decision of artifact.metadata.decisions) {
		assertRefs(decision.sourceRefs, sourceIds, `Decision ${decision.id}`);
	}
	for (const assumption of artifact.metadata.assumptions) {
		assertRefs(assumption.sourceRefs, sourceIds, `Assumption ${assumption.id}`);
	}

	const itemsBefore = itemIndex(base);
	const plannedAddIds = artifact.conceptChanges.flatMap((change) =>
		change.add.map(({ item }) => item.id),
	);
	assertUnique(plannedAddIds, "Artifact added items");
	for (const itemId of plannedAddIds) {
		if (itemsBefore.has(itemId)) {
			throw new SpecificationMaterializationError(
				"SPECIFICATION_DUPLICATE_ID",
				`Artifact cannot add existing item ${itemId}`,
			);
		}
	}
	const availableItemIds = new Set([...itemsBefore.keys(), ...plannedAddIds]);
	const available = {
		intentInputs: intentInputIds,
		sources: sourceIds,
		decisions: decisionIds,
		assumptions: assumptionIds,
		items: availableItemIds,
	};
	assertUnique(
		artifact.metadata.decisionChanges.map(({ id }) => id),
		"Artifact Decision changes",
	);
	for (const change of artifact.metadata.decisionChanges) {
		const decision = base.metadata.decisions.find(({ id }) => id === change.id);
		if (!decision) {
			throw new SpecificationMaterializationError(
				"SPECIFICATION_DECISION_NOT_FOUND",
				`Artifact cannot modify unknown Decision ${change.id}`,
			);
		}
		assertImpact(change.impact, available, `Modify Decision ${change.id}`);
		if (change.patch.sourceRefs) {
			assertRefs(change.patch.sourceRefs, sourceIds, `Decision ${change.id}`);
		}
		Object.assign(decision, structuredClone(change.patch), {
			governance: { ...decision.governance, lastModifiedByArtifact: artifact.artifactId },
		});
	}
	assertUnique(
		artifact.metadata.assumptionChanges.map(({ id }) => id),
		"Artifact Assumption changes",
	);
	for (const change of artifact.metadata.assumptionChanges) {
		const assumption = base.metadata.assumptions.find(({ id }) => id === change.id);
		if (!assumption) {
			throw new SpecificationMaterializationError(
				"SPECIFICATION_ASSUMPTION_NOT_FOUND",
				`Artifact cannot modify unknown Assumption ${change.id}`,
			);
		}
		assertImpact(change.impact, available, `Modify Assumption ${change.id}`);
		if (change.patch.sourceRefs) {
			assertRefs(change.patch.sourceRefs, sourceIds, `Assumption ${change.id}`);
		}
		Object.assign(assumption, structuredClone(change.patch), {
			governance: { ...assumption.governance, lastModifiedByArtifact: artifact.artifactId },
		});
	}
	const targetedItemIds = new Set<string>();

	for (const change of artifact.conceptChanges) {
		let concept = base.concepts.find(({ id }) => id === change.conceptId);
		if (concept && change.concept) {
			throw new SpecificationMaterializationError(
				"SPECIFICATION_CONCEPT_ALREADY_EXISTS",
				`Existing concept ${change.conceptId} cannot be redeclared`,
			);
		}
		if (!concept && !change.concept) {
			throw new SpecificationMaterializationError(
				"SPECIFICATION_CONCEPT_NOT_FOUND",
				`New concept ${change.conceptId} requires a concept descriptor`,
			);
		}
		if (!concept) {
			const descriptor = change.concept as NonNullable<typeof change.concept>;
			assertRefs(
				descriptor.sourceRefs,
				sourceIds,
				`Concept ${change.conceptId}`,
			);
			concept = {
				id: change.conceptId,
				...structuredClone(descriptor),
				governance: {
					introducedByArtifact: artifact.artifactId,
				},
				items: [],
			};
			base.concepts.push(concept);
		} else if (change.conceptPatch) {
			Object.assign(concept, structuredClone(change.conceptPatch), {
				governance: { ...concept.governance, lastModifiedByArtifact: artifact.artifactId },
			});
		}

		for (const operation of change.add) {
			if (targetedItemIds.has(operation.item.id)) {
				throw new SpecificationMaterializationError(
					"SPECIFICATION_AMBIGUOUS_CHANGE",
					`Item ${operation.item.id} is targeted more than once`,
				);
			}
			targetedItemIds.add(operation.item.id);
			assertImpact(operation.impact, available, `Add ${operation.item.id}`);
			assertRefs(
				operation.item.sourceRefs,
				sourceIds,
				`Item ${operation.item.id}`,
			);
			assertRefs(
				operation.item.decisionRefs,
				decisionIds,
				`Item ${operation.item.id}`,
			);
			assertRefs(
				operation.item.assumptionRefs,
				assumptionIds,
				`Item ${operation.item.id}`,
			);
			assertRefs(
				operation.item.relations.map(({ itemRef }) => itemRef),
				availableItemIds,
				`Item ${operation.item.id} relations`,
			);
			concept.items.push({
				...structuredClone(operation.item),
				status: "active",
				governance: {
					introducedByArtifact: artifact.artifactId,
					lastModifiedByArtifact: artifact.artifactId,
				},
			});
		}

		for (const operation of change.modify) {
			if (targetedItemIds.has(operation.itemId)) {
				throw new SpecificationMaterializationError(
					"SPECIFICATION_AMBIGUOUS_CHANGE",
					`Item ${operation.itemId} is targeted more than once`,
				);
			}
			targetedItemIds.add(operation.itemId);
			const item = concept.items.find(({ id }) => id === operation.itemId);
			if (!item) {
				throw new SpecificationMaterializationError(
					"SPECIFICATION_ITEM_NOT_FOUND",
					`Concept ${concept.id} does not contain item ${operation.itemId}`,
				);
			}
			if (item.status === "retired") {
				throw new SpecificationMaterializationError(
					"SPECIFICATION_ITEM_RETIRED",
					`Retired item ${operation.itemId} cannot be modified`,
				);
			}
			assertImpact(operation.impact, available, `Modify ${operation.itemId}`);
			Object.assign(item, structuredClone(operation.patch), {
				governance: {
					...item.governance,
					lastModifiedByArtifact: artifact.artifactId,
				},
			});
		}

		for (const operation of change.retire) {
			if (targetedItemIds.has(operation.itemId)) {
				throw new SpecificationMaterializationError(
					"SPECIFICATION_AMBIGUOUS_CHANGE",
					`Item ${operation.itemId} is targeted more than once`,
				);
			}
			targetedItemIds.add(operation.itemId);
			const item = concept.items.find(({ id }) => id === operation.itemId);
			if (!item) {
				throw new SpecificationMaterializationError(
					"SPECIFICATION_ITEM_NOT_FOUND",
					`Concept ${concept.id} does not contain item ${operation.itemId}`,
				);
			}
			if (item.status === "retired") {
				throw new SpecificationMaterializationError(
					"SPECIFICATION_ITEM_RETIRED",
					`Item ${operation.itemId} is already retired`,
				);
			}
			assertImpact(operation.impact, available, `Retire ${operation.itemId}`);
			item.status = "retired";
			item.governance.lastModifiedByArtifact = artifact.artifactId;
			item.retirement = {
				reason: operation.reason,
				retiredByArtifact: artifact.artifactId,
			};
		}
	}

	base.governance.lastArtifactId = artifact.artifactId;
	assertSpecificationBaseIntegrity(base);
	return base;
}

/** Exposes schema-only validation for admission gates and tooling. */
export function validateSpecificationBase(
	value: unknown,
): value is SpecificationBase {
	return specificationBaseSchema.safeParse(value).success;
}

/** Exposes schema-only validation for admission gates and tooling. */
export function validateSpecificationArtifact(
	value: unknown,
): value is SpecificationArtifact {
	return specificationArtifactSchema.safeParse(value).success;
}

/** Specification supplies its concrete contract through the Kernel inversion boundary. */
export const specificationDocumentRuntime = createAuthoredDocumentRuntime({
	id: SPECIFICATION_ARTIFACT_CONTRACT_ID,
	baseSchema: specificationBaseSchema,
	artifactSchema: specificationArtifactSchema,
	initialize() {
		return emptySpecificationBase();
	},
	materialize: materializeValidatedSpecificationArtifact,
});

export function createEmptySpecificationBase(): SpecificationBase {
	return specificationDocumentRuntime.initialize(undefined);
}

export const parseSpecificationBaseYaml =
	specificationDocumentRuntime.parseBaseYaml;
export const parseSpecificationArtifactYaml =
	specificationDocumentRuntime.parseArtifactYaml;
export const stringifySpecificationBaseYaml =
	specificationDocumentRuntime.stringifyBaseYaml;
export const stringifySpecificationArtifactYaml =
	specificationDocumentRuntime.stringifyArtifactYaml;

export function materializeSpecificationArtifact(
	base: unknown,
	artifact: unknown,
): SpecificationBase {
	return specificationDocumentRuntime.materialize(base, artifact);
}

/**
 * Stage-owned merge behavior for the current Specification snapshot. Kernel
 * supplies atomic publication and snapshot-conflict protection; this contract
 * supplies only Specification semantics.
 */
export const specificationCurrentSnapshotMergeContract: BaseMergeContract = {
	ref: "stage.base-merge/specification-current-snapshot",
	version: "1",
	merge({ current, artifacts }): JsonObject {
		if (artifacts.length !== 1 || artifacts[0]?.output !== "specification") {
			throw new SpecificationMaterializationError(
				"SPECIFICATION_INVALID_PUBLICATION",
				"Specification publication requires exactly one specification Artifact",
			);
		}
		const base =
			Object.keys(current.document).length === 0
				? createEmptySpecificationBase()
				: current.document;
		return materializeSpecificationArtifact(base, artifacts[0].value);
	},
};

export * from "../../../../workflows/stages/specification/contracts/specification-artifact.schema.ts";
export * from "../../../../workflows/stages/specification/contracts/specification-base.schema.ts";
