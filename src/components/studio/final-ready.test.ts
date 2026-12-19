import { describe, expect, it } from "vitest";
import { finalIsReady } from "./creative-workspace";
import { shortlistStep } from "./shortlist-page";

describe("finalIsReady (all four steps ticked)", () => {
  it("only when a final is ready", () => {
    expect(finalIsReady({ status: "has_final", finals: [] })).toBe(true);
    expect(finalIsReady({ status: "previews_ready", finals: [{ state: "ready" }] })).toBe(true);
    for (const state of ["queued", "making", "checking", "blocked", "failed"]) expect(finalIsReady({ status: "previews_ready", finals: [{ state }] })).toBe(false);
    expect(finalIsReady({ status: "previews_ready", finals: [] })).toBe(false);
  });
});

describe("the Shortlist's step", () => {
  it("is 3 while it is empty or loading, 4 once something waits", () => {
    expect(shortlistStep(0)).toBe(3);
    expect(shortlistStep(1)).toBe(4);
  });
});
