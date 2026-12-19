import { describe, expect, it } from "vitest";
import { finalIsReady } from "./creative-workspace";

describe("finalIsReady (all four steps ticked)", () => {
  it("only when a final is ready", () => {
    expect(finalIsReady({ status: "has_final", finals: [] })).toBe(true);
    expect(finalIsReady({ status: "previews_ready", finals: [{ state: "ready" }] })).toBe(true);
    for (const state of ["queued", "making", "checking", "blocked", "failed"]) expect(finalIsReady({ status: "previews_ready", finals: [{ state }] })).toBe(false);
    expect(finalIsReady({ status: "previews_ready", finals: [] })).toBe(false);
  });
});
