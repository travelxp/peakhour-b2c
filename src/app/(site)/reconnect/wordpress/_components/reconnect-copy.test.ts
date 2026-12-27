import { describe, it, expect } from "vitest";
import { errCopy } from "./reconnect-copy";

describe("reconnect errCopy", () => {
  it("RECONNECT_FORBIDDEN names the owning account and points shell-owned sites to the claim flow", () => {
    const c = errCopy("RECONNECT_FORBIDDEN", "x");
    expect(c.title).toBe("This site belongs to another account");
    expect(c.body).toContain("claim");
  });

  it("codes the API no longer returns fall through to the generic message", () => {
    for (const code of ["RECONNECT_NO_ACCOUNT", "RECONNECT_NO_BUSINESS", "RECONNECT_ORG_HAS_SITE"]) {
      expect(errCopy(code, "fallback")).toEqual({ title: "Something went wrong", body: "fallback" });
    }
  });

  it("keeps the live codes", () => {
    expect(errCopy("RECONNECT_CODE_MISMATCH", "x").title).toBe("That code doesn't match");
    expect(errCopy("RECONNECT_NOT_FOUND", "x").title).toBe("Site not found");
  });
});
