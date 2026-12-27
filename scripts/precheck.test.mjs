import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GUARD_TESTS, commands } from "./precheck.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("npm run precheck", () => {
  it("lists only guard tests that exist, so a rename or a delete fails here and not silently there", () => {
    for (const f of GUARD_TESTS) expect(existsSync(path.join(ROOT, f)), f).toBe(true);
    expect(new Set(GUARD_TESTS).size).toBe(GUARD_TESTS.length);
  });

  it("runs the type-check, lint, guards and changed-file tests; --fast drops the first two", () => {
    expect(commands().map((c) => c.name)).toEqual(["type-check", "lint", "guard tests", "tests related to your changes"]);
    expect(commands({ fast: true }).map((c) => c.name)).toEqual(["guard tests", "tests related to your changes"]);
    expect(commands().find((c) => c.name === "type-check").cmd).toBe("npx tsc --noEmit");
  });

  it("adds the build and the bundle budget as one command only when asked, since the budget reads the build", () => {
    expect(commands().some((c) => c.cmd.includes("budget"))).toBe(false);
    expect(commands({ budget: true }).find((c) => c.name === "build + bundle budget").cmd).toBe("npm run build && npm run budget");
  });

  it("passes every guard test to one vitest run, and selects changed tests against the base given", () => {
    const guard = commands().find((c) => c.name === "guard tests").cmd;
    for (const f of GUARD_TESTS) expect(guard).toContain(f);
    expect(commands({ base: "origin/x" }).find((c) => c.name.startsWith("tests related")).cmd).toContain("--changed origin/x");
  });
});
