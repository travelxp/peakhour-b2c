import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, newActionKey: () => ({}), api: {} }));

const { draftPlan } = await import("@/lib/api/campaign-plan");
const { NO_CHIPS, applyChips, sentenceWithWhere } = await import("./campaign-chips");

const base = () => draftPlan({ goal: "orders", text: "Sell hampers" }, { id: "new", now: new Date("2026-12-05T09:00:00Z"), currency: "INR", connections: { meta: "connected" }, endDate: "2026-12-20" });

describe("the + chips on New campaign", () => {
  it("add nothing when none was touched", () => {
    const p = base();
    expect(applyChips(p, NO_CHIPS)).toEqual(p);
  });
  it("write products, the structured offer beside its words, places and dates onto the plan", () => {
    const p = applyChips(base(), {
      ...NO_CHIPS,
      productIds: ["a", "b"],
      offerText: " 10% off ",
      offer: { kind: "percent", value: 10 },
      settings: { meta: { locations: { include: [{ kind: "city", key: "kochi", name: "Kochi" }], exclude: [] } } },
      startDate: "2026-12-10",
      endDate: "2026-12-24",
    });
    expect(p.productIds).toEqual(["a", "b"]);
    expect(p.offer).toEqual({ kind: "percent", value: 10 });
    expect(p.brief.offer).toBe("10% off");
    expect(p.channelSettings.meta?.locations).toEqual({ include: [{ kind: "city", key: "kochi", name: "Kochi" }], exclude: [] });
    expect([p.startDate, p.endDate]).toEqual(["2026-12-10", "2026-12-24"]);
  });
  it("keep 'no offer' off the plan", () => {
    expect(applyChips(base(), { ...NO_CHIPS, offer: { kind: "none" } })).not.toHaveProperty("offer");
  });
  it("put typed places into the sentence unless it already names a place", () => {
    expect(sentenceWithWhere("Sell hampers", " Kochi and Pune ", false)).toBe("Sell hampers in Kochi and Pune");
    expect(sentenceWithWhere("Sell hampers in Goa", "Pune", true)).toBe("Sell hampers in Goa");
    expect(sentenceWithWhere("Sell hampers", "", false)).toBe("Sell hampers");
  });
});
