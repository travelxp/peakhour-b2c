import { describe, expect, it } from "vitest";
import { hasAdConnection, newCampaignActionLabel, newCampaignOptions } from "./growth-v2-setup";

const live = (provider: string) => ({ provider, connected: true });
const stale = (provider: string) => ({ provider, connected: false, status: "needs_reauth" });
const meta = {
  provider: "facebook",
  connected: true,
  account: { extra: { capabilities: { ads: { enabled: true } }, adAccounts: [{ id: "act_1" }] } },
};
const rowOf = (o: ReturnType<typeof newCampaignOptions>, key: string) => o.find((r) => r.key === key)!;

describe("newCampaignOptions", () => {
  it("is always the same five channels in the same order", () => {
    for (const input of [[], [meta, live("google_ads")], [stale("x_ads")]]) {
      expect(newCampaignOptions(input).map((r) => r.key)).toEqual(["meta", "google", "x", "linkedin", "tiktok"]);
    }
  });

  it("with nothing connected: Connect for four channels (to Connected accounts), TikTok unavailable", () => {
    const o = newCampaignOptions([]);
    for (const k of ["meta", "google", "x", "linkedin"]) {
      expect(rowOf(o, k)).toMatchObject({ state: "connect", href: "/dashboard/integrations" });
      expect(newCampaignActionLabel(rowOf(o, k))).toBe("Connect");
    }
    expect(rowOf(o, "tiktok")).toMatchObject({ state: "unavailable", href: undefined, note: "TikTok ads aren't in Peakhour yet" });
    expect(newCampaignActionLabel(rowOf(o, "tiktok"))).toBe("Not available yet");
  });

  it("a live channel opens its create form: Meta, Google and X on the Ads hub with ?new=1", () => {
    const o = newCampaignOptions([meta, live("google_ads"), live("x_ads")]);
    expect(rowOf(o, "meta")).toMatchObject({ state: "connected", href: "/dashboard/growth/campaigns?channel=meta&new=1" });
    expect(rowOf(o, "google")).toMatchObject({ state: "connected", href: "/dashboard/growth/campaigns?channel=google&new=1" });
    expect(rowOf(o, "x")).toMatchObject({ state: "connected", href: "/dashboard/growth/campaigns?channel=x&new=1" });
    expect(newCampaignActionLabel(rowOf(o, "x"))).toBe("New campaign");
  });

  it("on the Ads hub, a channel's row keeps the account being looked at, and nothing else", () => {
    const here = new URLSearchParams("channel=google&customer=2222222222&adAccount=act_9&account=a1&utm=x");
    const o = newCampaignOptions([meta, live("google_ads"), live("x_ads")], here);
    expect(rowOf(o, "google").href).toBe("/dashboard/growth/campaigns?channel=google&customer=2222222222&new=1");
    expect(rowOf(o, "meta").href).toBe("/dashboard/growth/campaigns?channel=meta&adAccount=act_9&new=1");
    expect(rowOf(o, "x").href).toBe("/dashboard/growth/campaigns?channel=x&account=a1&new=1");
  });

  it("LinkedIn needs BOTH connections: the posts page (linkedin_content) and the ads that boost them (linkedin_ads)", () => {
    const row = (rows: Parameters<typeof newCampaignOptions>[0]) => rowOf(newCampaignOptions(rows), "linkedin");
    expect(row([live("linkedin_ads")])).toMatchObject({ state: "connect", href: "/dashboard/integrations", note: "Connect your LinkedIn posts to boost one" });
    expect(row([live("linkedin_content")])).toMatchObject({ state: "connect", note: "Connect LinkedIn Ads to boost a post" });
    expect(row([stale("linkedin_ads"), live("linkedin_content")])).toMatchObject({ state: "reconnect", href: "/dashboard/integrations" });
    expect(row([stale("linkedin_ads")]).state).toBe("connect");
    // a stale content connection still shows the page (with its banner), so it does not block a boost
    expect(row([live("linkedin_ads"), stale("linkedin_content")]).state).toBe("connected");
    expect(row([live("linkedin_ads"), live("linkedin_content")]).state).toBe("connected");
  });

  it("a live LinkedIn opens the Boost tab and says it starts from a post", () => {
    const r = rowOf(newCampaignOptions([live("linkedin_ads"), live("linkedin_content")]), "linkedin");
    expect(r).toMatchObject({ state: "connected", href: "/dashboard/growth/campaigns/new?channel=linkedin", note: "Starts from one of your LinkedIn posts" });
    expect(newCampaignActionLabel(r)).toBe("Boost a post");
  });

  it("a stale connection says Reconnect and goes to Connected accounts, never to the create form", () => {
    const o = newCampaignOptions([stale("x_ads"), stale("google_ads"), stale("linkedin_ads"), live("linkedin_content")]);
    for (const k of ["x", "google", "linkedin"]) {
      expect(rowOf(o, k)).toMatchObject({ state: "reconnect", href: "/dashboard/integrations" });
      expect(newCampaignActionLabel(rowOf(o, k))).toBe("Reconnect");
    }
    expect(rowOf(o, "meta").state).toBe("connect");
  });

  it("TikTok is unavailable whatever is connected", () => {
    expect(rowOf(newCampaignOptions([meta, live("google_ads"), live("x_ads"), live("linkedin_ads"), live("linkedin_content"), live("tiktok")]), "tiktok").state).toBe("unavailable");
  });
});

describe("hasAdConnection", () => {
  it("counts a connection that has no New campaign entry, or a stale one", () => {
    expect(hasAdConnection([])).toBe(false);
    expect(hasAdConnection([live("linkedin_ads")])).toBe(true);
    expect(hasAdConnection([stale("x_ads")])).toBe(true);
  });
});
