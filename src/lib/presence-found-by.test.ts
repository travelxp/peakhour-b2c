import { describe, expect, it } from "vitest";
import { foundByView, type FoundByResponse } from "@/lib/presence-found-by";

const ready: FoundByResponse = {
  state: "ready",
  month: "2026-11",
  brand: { searches: 2310, sharePct: 36, examples: ["table story kochi"] },
  nonBrand: { searches: 4110, sharePct: 64, examples: ["spice shop near me", "christmas hamper kochi"] },
  thresholdTerms: 2,
  brandTerms: ["table story"],
  termsSource: "seeded",
};

describe("foundByView", () => {
  it("nothing loaded yet draws nothing", () => {
    expect(foundByView(undefined, "Google")).toBeNull();
  });
  it("two meters with counts, shares and example words, and a note for the left-out threshold terms", () => {
    const v = foundByView(ready, "Google");
    expect(v).toMatchObject({ kind: "meters", month: "2026-11" });
    if (v?.kind !== "meters") return;
    expect(v.rows[0]).toEqual({ key: "brand", title: "Searched for your name", examples: "“table story kochi”", count: "2,310 · 36%", sharePct: 36 });
    expect(v.rows[1].examples).toBe("“spice shop near me”, “christmas hamper kochi”");
    expect(v.note).toBe('2 searches Google reported only as "fewer than" a few are left out.');
  });
  it("no threshold terms, no note", () => {
    const v = foundByView({ ...ready, thresholdTerms: 0 } as FoundByResponse, "Google");
    expect(v?.kind === "meters" && v.note).toBeNull();
  });
  it("a month not sent, threshold-only terms and an unreadable name each say so, never a split", () => {
    expect(foundByView({ state: "no_answer", reason: "no_month" }, "Google")).toMatchObject({ kind: "none", text: expect.stringContaining("once a month") });
    expect(foundByView({ state: "no_answer", reason: "no_counted_terms" }, "Google")).toMatchObject({ kind: "none", text: expect.stringContaining("fewer than") });
    expect(foundByView({ state: "no_answer", reason: "read_failed" }, "Google")).toMatchObject({ kind: "none" });
  });
  it("brand terms the api could not work out are passed through in its words", () => {
    expect(foundByView({ state: "unassertable", month: "2026-11", reason: "no_brand_terms", message: "Add your brand terms." }, "Google")).toEqual({ kind: "unassertable", text: "Add your brand terms." });
  });
});
