import { readFile } from "node:fs/promises";
import path from "node:path";
import { createIntentLoomRuntime } from "../../../src/composition/create-runtime.ts";

const [runId, pendingId, versionText, sourceFile, state, key] = Bun.argv.slice(2);
if (!runId || !pendingId || !versionText || !sourceFile || !state || !key) {
	throw new Error(
		"Usage: submit-candidate <run> <pending> <version> <source> <state> <key>",
	);
}

const root = path.resolve(import.meta.dir, "..");
const runtime = createIntentLoomRuntime({ projectRoot: root });
let candidate: unknown;
let codeResult: unknown;
if (sourceFile.startsWith("@run:")) {
	const sourceStep = sourceFile.slice("@run:".length);
	const run = await runtime.store.loadRun(runId);
	const sourceOutput = (
		run.latestStepResults[run.stageId]?.[sourceStep]?.output as
			| { candidate?: unknown; codeResult?: unknown }
			| undefined
	);
	candidate = sourceOutput?.candidate;
	codeResult = sourceOutput?.codeResult;
} else {
	const source = JSON.parse(
		await readFile(path.resolve(root, sourceFile), "utf8"),
	) as { output?: { candidate?: unknown }; candidate?: unknown };
	candidate = source.output?.candidate ?? source.candidate;
}
if (!candidate) throw new Error(`Candidate not found in ${sourceFile}`);

const result = await runtime.kernel.submit(
	runId,
	pendingId,
	{
		state,
		output: codeResult
			? { candidate, codeResult }
			: state === "approved" || state === "ready_for_confirmation"
				? { candidate, findings: [] }
				: { candidate },
	},
	Number(versionText),
	key,
);
console.log(JSON.stringify(result, null, 2));
