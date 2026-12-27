import { describe, expect, it } from "vitest";
import { channelBudget, draftPlan, type CampaignPlan, type PlanAppKey } from "./campaign-plan";
import type { SettingsChannelKey } from "@/lib/channel-settings-spec";

/**
 * The SAME table as the api's `tests/unit/plan-split-parity.test.ts` (the split Start sends), fed to the page's own maths. The two differ only by a bug: the page would then promise a split Start does not send.
 * Change a case here and there together.
 */
const PARITY_CASES: Array<{ name: string; on: PlanAppKey[]; budget: number; shares?: Partial<Record<SettingsChannelKey, number>>; expected: Partial<Record<SettingsChannelKey, number>> }> = [
  { name: "fixed weights, Instagram and Google", on: ["instagram", "google_search"], budget: 10000, expected: { meta: 6429, google: 3571 } },
  { name: "TikTok on beside Meta: TikTok has no share, as Start sends it", on: ["instagram", "facebook", "tiktok"], budget: 5500, expected: { meta: 5500 } },
  { name: "a draft's split over exactly the channels on", on: ["instagram", "google_search"], budget: 10000, shares: { meta: 70, google: 30 }, expected: { meta: 7000, google: 3000 } },
  { name: "a split that names TikTok is stale (TikTok is not a channel that spends), so the weights apply", on: ["instagram", "tiktok"], budget: 10000, shares: { meta: 60, tiktok: 40 }, expected: { meta: 10000 } },
  { name: "a stale split (a channel left out) is ignored", on: ["instagram", "google_search", "linkedin"], budget: 10000, shares: { meta: 70, google: 30 }, expected: { meta: 5072, google: 2816, linkedin: 2112 } },
  { name: "a split that does not add to 100 is ignored", on: ["instagram", "google_search"], budget: 10000, shares: { meta: 70, google: 20 }, expected: { meta: 6429, google: 3571 } },
  { name: "rounding goes to the largest share", on: ["instagram", "google_search", "linkedin"], budget: 1001, shares: { meta: 34, google: 33, linkedin: 33 }, expected: { meta: 341, google: 330, linkedin: 330 } },
];

const base = draftPlan({ goal: "orders", text: "x" }, { id: "p", now: new Date("2026-12-07T09:00:00Z"), currency: "INR", connections: { meta: "connected", google: "connected", linkedin: "connected", x: "connected", tiktok: "connected" } });
const CHANNELS: SettingsChannelKey[] = ["meta", "google", "linkedin", "x", "tiktok"];

describe("the page's split equals the split Start sends", () => {
  it.each(PARITY_CASES)("$name", (c) => {
    const apps = Object.fromEntries(Object.entries(base.apps).map(([k, v]) => [k, { ...v, on: c.on.includes(k as PlanAppKey) }])) as CampaignPlan["apps"];
    const plan: CampaignPlan = { ...base, apps, budget: c.budget, ...(c.shares ? { channelShares: c.shares } : {}) };
    const got = Object.fromEntries(CHANNELS.map((ch) => [ch, channelBudget(plan, ch)]).filter(([, n]) => (n as number) > 0));
    expect(got).toEqual(c.expected);
  });
});
