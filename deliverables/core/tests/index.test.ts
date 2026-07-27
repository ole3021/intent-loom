import { describe, expect, test } from "bun:test";

import { packageName } from "../src/index";

describe("@intent-loom/core", () => {
	test("exposes its package marker", () => {
		expect(packageName).toBe("@intent-loom/core");
	});
});
