import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadDotEnv } from "../src/env.js";

describe("loadDotEnv", () => {
  afterEach(() => { delete process.env.PLD_TEST_A; delete process.env.PLD_TEST_B; });

  it("reads a .env file but never overrides real environment variables", () => {
    const f = join(mkdtempSync(join(tmpdir(), "pld-env-")), ".env");
    writeFileSync(f, "PLD_TEST_A=from-file\nPLD_TEST_B=from-file\n");
    process.env.PLD_TEST_B = "from-shell";
    loadDotEnv(f);
    expect(process.env.PLD_TEST_A).toBe("from-file");
    expect(process.env.PLD_TEST_B).toBe("from-shell");
  });

  it("is fine when there is no file", () => {
    expect(() => loadDotEnv(join(tmpdir(), "does-not-exist-pld", ".env"))).not.toThrow();
  });
});
