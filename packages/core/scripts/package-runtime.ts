import { access, cp, mkdir, readFile, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const coreRoot = resolve(scriptDirectory, "..");
const repositoryRoot = resolve(coreRoot, "../..");
const runtimeRoot = join(coreRoot, "dist", "runtime");
const resourcesRoot = join(runtimeRoot, "resources");

await rm(runtimeRoot, { force: true, recursive: true });
await mkdir(runtimeRoot, { recursive: true });
await mkdir(resourcesRoot, { recursive: true });

const runtimeEntrypoints = [
	{
		source: join(coreRoot, "runtime", "index.ts"),
		output: "index.js",
	},
	{
		source: join(coreRoot, "runtime", "intent-cli.ts"),
		output: "intent-cli.js",
	},
	{
		source: join(repositoryRoot, "mcp", "intent-mcp.ts"),
		output: "intent-mcp.js",
	},
];

let buildFailed = false;
for (const entrypoint of runtimeEntrypoints) {
	const bundle = await Bun.build({
		entrypoints: [entrypoint.source],
		format: "esm",
		naming: entrypoint.output,
		outdir: runtimeRoot,
		sourcemap: "linked",
		target: "node",
		// The MCP entrypoint lives at the repository root, while these dependencies
		// belong to the published Core package. Keep them external so Node resolves
		// them from Core when the packaged executable runs.
		external: ["@modelcontextprotocol/sdk/*", "zod/*"],
	});
	if (!bundle.success) {
		buildFailed = true;
		for (const message of bundle.logs) console.error(message);
	}
}

if (buildFailed) {
	process.exitCode = 1;
} else {
	await Promise.all(
		["agents", "commands", "skills", "workflows"].map((directory) =>
			cp(join(repositoryRoot, directory), join(resourcesRoot, directory), {
				recursive: true,
			}),
		),
	);

	const packageManifest = JSON.parse(
		await readFile(join(coreRoot, "package.json"), "utf8"),
	) as { bin?: Record<string, string> };
	await Promise.all(
		Object.values(packageManifest.bin ?? {}).map((binPath) =>
			access(resolve(coreRoot, binPath)),
		),
	);
}
