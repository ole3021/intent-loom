import { expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FilePublicationTransaction } from "#kernel/persistence";
import { FileSolutionRepository } from "../infrastructure/file-solution-repository.ts";

test("persists Design Debt independently with optimistic revisions", async () => {
	const projectRoot = await mkdtemp(path.join(tmpdir(), "intent-loom-debt-"));
	const repository = new FileSolutionRepository(
		projectRoot,
		new FilePublicationTransaction(
			projectRoot,
			path.join(projectRoot, ".intent-loom", "cache", "v1"),
		),
	);
	const context = {
		runId: "run-1",
		stageId: "solution",
		definitionDigest: "a".repeat(64),
	};
	const debt = {
		id: "DEBT-MIGRATION-001",
		title: "Deferred migration",
		category: "deferred_design",
		status: "open",
		priority: "medium",
		severity: "medium",
		source: { stage: "solution", step: "review", reference: "review:1" },
		summary: "Migration is deferred.",
		impact: {
			scope: "app",
			description: "Migration remains pending.",
			affected_solution_specs: ["app:web@1"],
			related_specification_sources: [],
		},
		handling: {
			decision: "defer",
			rationale: "outside scope",
			review_or_resolution_trigger: "next migration intent",
		},
	};
	const created = await repository.publishDesignDebt(debt, context);
	expect(created.debtRef).toBe("DEBT-MIGRATION-001@1");
	expect(await repository.publishDesignDebt(debt, context)).toEqual(created);
	const updated = await repository.publishDesignDebt(
		{
			...debt,
			id: "DEBT-MIGRATION-001",
			expected_revision: 1,
			status: "accepted",
			change_summary: "Accepted for later work.",
		},
		{ ...context, runId: "run-2" },
	);
	expect(updated.debtRef).toBe("DEBT-MIGRATION-001@2");
	const register = JSON.parse(
		await readFile(
			path.join(projectRoot, "intent", "solution", "design-debt-register.yaml"),
			"utf8",
		),
	);
	expect(register.debts).toHaveLength(1);
	expect(register.debts[0]).toMatchObject({
		id: "DEBT-MIGRATION-001",
		revision: 2,
		status: "accepted",
	});
	expect(register.debts[0].revision_history).toHaveLength(2);
});
