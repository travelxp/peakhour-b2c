import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * CAMPNEW round 6 (1): the stock read keeps the previous answer while the next one loads, so an autosave (which moves `savedStamp`, part of the key) does not flicker the stock lines. A hook cannot be
 * driven without a DOM here, so this reads the source of `usePlanCover` and holds that line in place.
 */
describe("usePlanCover", () => {
  it("★keeps the previous answer while a new one loads (keepPreviousData)", () => {
    const src = readFileSync(join(__dirname, "use-plan-drafts.ts"), "utf8");
    const at = src.indexOf("export function usePlanCover");
    const body = src.slice(at, src.indexOf("\n}\n", at));
    expect(body).toContain("placeholderData: keepPreviousData");
    expect(body).toContain("savedStamp");
  });
});
