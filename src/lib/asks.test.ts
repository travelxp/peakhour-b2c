import { describe, expect, it } from "vitest";
import type { Insight } from "@/lib/insights";
import { answeredHeadline, answeredStrip, askChipCount, askChipFromParam, topicMatches, topicsForChip, trendPill, whereLine } from "./asks";
import { knowledgeGapsRow, needsChipCount } from "@/lib/insights";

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
  it("a chip's number is the topics listed under it, never another number", () => {
    expect(askChipCount({ items, knowledgeGaps: { count: 0, dismissible: false } }, "needs")).toBe(1);
    expect(askChipCount({ items, knowledgeGaps: { count: 0, dismissible: false } }, "rising")).toBe(2);
    expect(askChipCount({ items, knowledgeGaps: { count: 0, dismissible: false } }, "answered")).toBe(1);
  });
  it("a store-information topic needs an answer only while it has an open Knowledge request", () => {
    const more = [...items, t({ key: "s1", type: "missing_store_info", knowledgeRequestId: "r1" }), t({ key: "s2", type: "missing_store_info" })];
    expect(keysOf(more, "needs")).toEqual(["a", "s1"]);
  });
});
const keysOf = (items: Insight[], chip: Parameters<typeof topicsForChip>[1]) => topicsForChip(items, chip).map((i) => i.key);

describe("answered of asked, where, the strip", () => {
  it("says only, all and none; nothing when the api measured nothing", () => {
    expect(answeredHeadline({ count: 12, of: 41 })).toMatchObject({ text: "The assistant answered only 12 of 41", full: false });
    expect(answeredHeadline({ count: 23, of: 23 })).toMatchObject({ text: "The assistant answered all 23", full: true });
    expect(answeredHeadline({ count: Number.NaN, of: 18 })).toBeNull();
    expect(answeredHeadline({ count: Number.POSITIVE_INFINITY, of: 18 })).toBeNull();
    expect(answeredHeadline({ count: 99, of: 18 })).toMatchObject({ count: 18, of: 18, full: true });
    expect(answeredHeadline({ count: 0, of: 18 })?.text).toBe("The assistant answered none of 18");
    expect(answeredHeadline({ count: 30, of: 20 })?.text).toBe("The assistant answered all 20");
    expect(answeredHeadline(undefined)).toBeNull();
    expect(answeredHeadline({ count: 0, of: 0 })).toBeNull();
  });
  it("where: most first, only surfaces it has a name for", () => {
    const names = { whatsapp: "WhatsApp", storefront: "Website chat" };
    expect(whereLine({ storefront: 6, whatsapp: 24, evil: 9, other: 0 }, names)).toBe("WhatsApp 24 · Website chat 6");
    expect(whereLine(undefined, names)).toBe("");
  });
  it("the strip is the closed topics, newest first, five at most", () => {
    const closed = Array.from({ length: 7 }, (_, i) => t({ key: `c${i}`, status: "closed", lastAskedAt: `2026-11-0${i + 1}` }));
    expect(answeredStrip([...closed, t({ key: "open" })]).map((i) => i.key)).toEqual(["c6", "c5", "c4", "c3", "c2"]);
  });
  it("the Knowledge row says 'more' once topics are listed for some of the questions", () => {
    expect(knowledgeGapsRow({ knowledgeGaps: { count: 3, dismissible: false } }, true)?.label).toBe("3 more questions to answer");
    expect(knowledgeGapsRow({ knowledgeGaps: { count: 1, dismissible: false } }, true)?.label).toBe("1 more question to answer");
    expect(knowledgeGapsRow({ knowledgeGaps: { count: 1, dismissible: false } })?.label).toBe("1 question to answer");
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

describe("the Needs chip is the api's needsAction", () => {
  it("chip = topics that need an answer + one for the leftover Knowledge row, for any mix of topics", () => {
    const items = [t({ key: "a", type: "missing_product_info", status: "open" }), t({ key: "b", type: "missing_store_info", status: "open", knowledgeRequestId: "r" }), t({ key: "c", type: "missing_store_info", status: "open" }), t({ key: "d", type: "product_demand", status: "closed" })];
    for (const leftover of [0, 1, 2, 5]) {
      const data = { windowDays: 28, since: "", needsAction: 2 + (leftover > 0 ? 1 : 0), counts: {}, knowledgeGaps: { count: 9, dismissible: false, leftover }, quietCount: 0, items } as never;
      expect(askChipCount(data, "needs")).toBe((data as { needsAction: number }).needsAction);
      expect(needsChipCount(data)).toBe(askChipCount(data, "needs"));
    }
  });
  it("the other chips count what they list", () => {
    const items = [t({ key: "a", type: "missing_product_info", status: "open", trend: "up" }), t({ key: "d", type: "product_demand", status: "closed" }), t({ key: "e", type: "price_concern" as never, status: "dismissed" })];
    const data = { items, knowledgeGaps: { count: 4, dismissible: false, leftover: 4 } } as never;
    expect([askChipCount(data, "rising"), askChipCount(data, "answered"), askChipCount(data, "not_now")]).toEqual([1, 1, 1]);
  });
});
