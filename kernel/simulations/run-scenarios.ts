import { rm } from "node:fs/promises";
import type { JsonObject } from "../core/types.ts";
import {
	confirmationRef,
	INTERACTION_REQUEST_SCHEMA_VERSION,
	INTERACTION_RESPONSE_SCHEMA_VERSION,
	Kernel,
	writeWorkspaceText,
} from "../index.ts";
import type { KernelAdapters } from "../ports/adapters.ts";
import {
	createSpecificationMvpDefinitionRoot,
	repositoryRoot,
} from "../testing/fixture-workspace.ts";
import {
	ScriptedAgentAdapter,
	ScriptedInteractionAdapter,
} from "../testing/scripted-adapters.ts";
import { gateRejectedDraft, validDraft } from "../tests/fixtures.ts";

const specificationOutput = (artifact: JsonObject) => ({
	artifacts: { specification: artifact },
});

function adapters(
	agent: ConstructorParameters<typeof ScriptedAgentAdapter>[0],
	interaction: ConstructorParameters<typeof ScriptedInteractionAdapter>[0] = {},
): KernelAdapters {
	return {
		agent: new ScriptedAgentAdapter(agent),
		interaction: new ScriptedInteractionAdapter(interaction),
	};
}

function summary(name: string, outcome: Awaited<ReturnType<Kernel["start"]>>) {
	return {
		name,
		runId: outcome.run.id,
		status: outcome.run.status,
		currentStep: outcome.run.currentStep,
		stepPath: outcome.run.stepResults.map(({ stepId, status }) => ({
			stepId,
			status,
		})),
		gateResults: outcome.run.gateResults,
		artifactsCreated: Object.keys(outcome.artifacts ?? {}),
		artifactPaths: outcome.run.artifactPaths,
		failureReason: outcome.run.failureReason,
	};
}

async function main() {
	const definitionRoot = await createSpecificationMvpDefinitionRoot();
	try {
		const kernel = new Kernel(repositoryRoot, { definitionRoot });
		const clarifiedDraft = validDraft(
			"团队任务看板",
			"任务负责人可以看到分配给自己的任务并收到通知",
		);
		(clarifiedDraft.decisions as JsonObject[]).push({
			id: "DEC-001",
			statement: "只通知任务负责人，不向整个项目广播",
			sourceRefs: [confirmationRef("notification-scope", "scope")],
		});
		const clarification = await kernel.start(
			"workflow/specification-mvp",
			{
				originalRequest: "为小型团队提供任务看板，新任务产生时发送通知。",
			},
			adapters(
				{
					"form-draft": [
						specificationOutput(validDraft("团队任务看板")),
						specificationOutput(clarifiedDraft),
					],
					"semantic-review": [
						{
							clarificationRequest: {
								schemaVersion: INTERACTION_REQUEST_SCHEMA_VERSION,
								id: "notification-scope",
								title: "确认通知范围",
								questions: [
									{
										id: "scope",
										prompt: "新任务应通知哪些人？",
										kind: "single-select",
										options: [
											{ label: "仅负责人", value: "assignee" },
											{ label: "全体成员", value: "team" },
										],
										required: true,
									},
								],
							},
						},
						{ result: { reviewDisposition: "accepted" } },
					],
				},
				{
					clarification: [
						{
							response: {
								schemaVersion: INTERACTION_RESPONSE_SCHEMA_VERSION,
								requestId: "notification-scope",
								answers: { scope: "assignee" },
							},
						},
					],
				},
			),
		);

		const gateRejected = await kernel.start(
			"workflow/specification-mvp",
			{ originalRequest: "允许忘记密码的用户通过邮件重置密码。" },
			adapters({
				"form-draft": [specificationOutput(gateRejectedDraft())],
				"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
			}),
			{ maxSteps: 5 },
		);

		const directSuccessDraft = validDraft(
			"门诊预约提醒",
			"患者会在预约时间前二十四小时收到一次提醒",
		);
		const directSuccess = await kernel.start(
			"workflow/specification-mvp",
			{ originalRequest: "患者应在门诊预约前 24 小时收到一次提醒。" },
			adapters({
				"form-draft": [specificationOutput(directSuccessDraft)],
				"semantic-review": [{ result: { reviewDisposition: "accepted" } }],
			}),
		);

		const report = {
			generatedAt: new Date().toISOString(),
			workflowRef: "workflow/specification-mvp",
			scenarios: [
				summary("澄清后修订并通过", clarification),
				summary("Gate 未验证并回到 Draft", gateRejected),
				summary("语义明确且 Gate 通过", directSuccess),
			],
		};

		await writeWorkspaceText(
			repositoryRoot,
			".loom/kernel-simulations/latest-report.json",
			`${JSON.stringify(report, null, 2)}\n`,
		);
		console.log(JSON.stringify(report, null, 2));
	} finally {
		await rm(definitionRoot, { recursive: true, force: true });
	}
}

await main();
