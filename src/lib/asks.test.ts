import { describe, expect, it } from "vitest";
import type { Insight } from "@/lib/insights";
import { askChipCount, askChipFromParam, topicMatches, topicsForChip, trendPill } from "./asks";

const t = (over: Partial<Insight>): Insight =>
  ({ key: "k", type: "product_demand", title: "Delivery before Christmas", count: 4, shopperDays: 3, trend: "flat", why: "", nextStep: { label: "Add an answer", kind: "knowledge" }, dismissible: true, status: "open", evidence: { available: 1, expired: 0 }, surfaces: [], lastAskedAt: "", ...over }) as Insight;

describe("topic chips", () => {
  const items = [
    t({ key: "a", type: "product_demand", trend: "up" }),
    t({ key: "b", type: "purchase_concern", trend: "new" }),
    t({ key: "c", type: "top_question", trend: "flat" }),
    t({ key: "d", status: "closed" }),
    t({ key: "e", status: "dismissed", trend: "up" }),
  ];
  const keys = (chip: Parameters<typeof topicsForChip>[1]) => topicsForChip(items, chip).map((i) => i.key);
  it("Needs an answer is the api's actionable open topics", () => expect(keys("needs")).toEqual(["a"]));
  it("Rising is open topics that are up or new", () => expect(keys("rising")).toEqual(["a", "b"]));
  it("Answered is closed and Not now is dismissed", () => {
    expect(keys("answered")).toEqual(["d"]);
    expect(keys("not_now")).toEqual(["e"]);
  });
  it("the needs count is the api's own number when it gives one", () => {
    expect(askChipCount(items, "needs", 7)).toBe(7);
    expect(askChipCount(items, "needs")).toBe(1);
    expect(askChipCount(items, "rising", 7)).toBe(2);
  });
});

describe("params, search and pills", () => {
  it("an unknown chip is the default", () => {
    expect(askChipFromParam("rising")).toBe("rising");
    expect(askChipFromParam("nonsense")).toBe("needs");
    expect(askChipFromParam(null)).toBe("needs");
  });
  it("matches the title or summary, ignoring case", () => {
    expect(topicMatches(t({}), "christmas")).toBe(true);
    expect(topicMatches(t({ summary: "Cut-off dates" }), "cut-off")).toBe(true);
    expect(topicMatches(t({}), "refund")).toBe(false);
    expect(topicMatches(t({}), "  ")).toBe(true);
  });
  it("every trend has words as well as an arrow", () => {
    for (const tr of ["up", "down", "new", "flat"] as const) expect(trendPill(tr).text.length).toBeGreaterThan(2);
  });
});
