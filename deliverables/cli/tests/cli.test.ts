import { describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));

describe("@intent-loom/cli", () => {
	test("runs the generated executable", async () => {
		const child = Bun.spawn(["node", "./dist/index.js"], {
			cwd: packageRoot,
			stderr: "pipe",
			stdout: "pipe",
		});

		const [exitCode, stderr, stdout] = await Promise.all([
			child.exited,
			new Response(child.stderr).text(),
			new Response(child.stdout).text(),
		]);

		expect(stderr).toBe("");
		expect(exitCode).toBe(0);
		expect(stdout.trim()).toBe("intent-loom CLI scaffold (@intent-loom/core)");
	});
});
