import { describe, expect, it } from "vitest";
import type { ConfirmPlanBody } from "@/lib/api/growth-v2";
import { PENDING_PLAN_TTL_MS, hasAdConnection, manualCampaignLinks, parsePendingPlan, pendingPlanKey, serializePendingPlan } from "./growth-v2-setup";

const live = (provider: string) => ({ provider, connected: true });
const stale = (provider: string) => ({ provider, connected: false, status: "needs_reauth" });

describe("manualCampaignLinks", () => {
  it("is empty with nothing connected", () => {
    expect(manualCampaignLinks([])).toEqual([]);
  });
  it("gives each connected channel its own entry, in the hub's order", () => {
    const links = manualCampaignLinks([live("google_ads"), live("x_ads")]);
    expect(links.map((l) => [l.key, l.href])).toEqual([
      ["x", "/dashboard/ads?channel=x&new=1"],
      ["google", "/dashboard/ads?channel=google"],
    ]);
  });
  it("opens Meta's New campaign dialog, the same href the Meta card uses", () => {
    const meta = {
      provider: "facebook",
      connected: true,
      account: { extra: { capabilities: { ads: { enabled: true } }, adAccounts: [{ id: "act_1" }] } },
    };
    expect(manualCampaignLinks([meta])).toEqual([{ key: "meta", label: "Create a Meta campaign", href: "/dashboard/ads?channel=meta&new=1" }]);
  });
  it("does not offer a stale connection, or LinkedIn (it has no New campaign)", () => {
    expect(manualCampaignLinks([stale("x_ads"), live("linkedin_ads")])).toEqual([]);
  });
});

const body: ConfirmPlanBody = { goals: [], currency: "INR", monthlyCeiling: 20000 };

describe("the remembered pending plan", () => {
  const now = 1_000_000_000_000;
  it("keys by business", () => {
    expect(pendingPlanKey("b1")).not.toBe(pendingPlanKey("b2"));
  });
  it("round-trips inside the link's 24 hours", () => {
    const raw = serializePendingPlan(body, now);
    expect(parsePendingPlan(raw, now + 1000)).toEqual({ sentAt: now, body });
    expect(parsePendingPlan(raw, now + PENDING_PLAN_TTL_MS - 1)?.sentAt).toBe(now);
  });
  it("expires with the link", () => {
    expect(parsePendingPlan(serializePendingPlan(body, now), now + PENDING_PLAN_TTL_MS)).toBeUndefined();
  });
  it("reads nothing from a missing, garbled, future or half-shaped value", () => {
    expect(parsePendingPlan(null, now)).toBeUndefined();
    expect(parsePendingPlan("{nope", now)).toBeUndefined();
    expect(parsePendingPlan(serializePendingPlan(body, now + 5000), now)).toBeUndefined();
    expect(parsePendingPlan(JSON.stringify({ sentAt: now, body: { goals: "x" } }), now)).toBeUndefined();
    expect(parsePendingPlan(JSON.stringify({ sentAt: now }), now)).toBeUndefined();
  });
});

describe("hasAdConnection", () => {
  it("counts a connection that has no New campaign entry, or a stale one", () => {
    expect(hasAdConnection([])).toBe(false);
    expect(hasAdConnection([live("linkedin_ads")])).toBe(true);
    expect(hasAdConnection([stale("x_ads")])).toBe(true);
  });
});
