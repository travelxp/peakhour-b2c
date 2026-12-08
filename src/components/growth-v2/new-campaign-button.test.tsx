import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NewCampaignButtonView, NewCampaignMenuBody } from "./new-campaign-button";
import { newCampaignOptions } from "@/lib/growth-v2-setup";

const live = (provider: string) => ({ provider, connected: true });

describe("New campaign button (NC-1)", () => {
  it("is a primary button labelled New campaign", () => {
    const out = renderToStaticMarkup(<NewCampaignButtonView integrations={[]} />);
    expect(out).toContain("New campaign");
    expect(out).not.toContain('disabled=""');
  });

  it("is disabled while the connections load", () => {
    const out = renderToStaticMarkup(<NewCampaignButtonView integrations={undefined} loading />);
    expect(out).toContain('disabled=""');
  });

  it("lists the five channels with the right action, and the one-line promise", () => {
    const out = renderToStaticMarkup(<NewCampaignMenuBody options={newCampaignOptions([live("google_ads"), live("linkedin_ads"), live("linkedin_content")])} />);
    for (const name of ["Meta", "Google", "X", "LinkedIn", "TikTok"]) expect(out).toContain(`>${name}<`);
    expect(out).toContain('href="/dashboard/growth/campaigns/new"');
    expect(out).toContain("Boost a post");
    expect(out).toContain("Starts from one of your LinkedIn posts");
    expect(out).toContain("Connect");
    // TikTok is a normal channel since 0f2b0225 (Phase 4 G5): not connected, it asks to Connect like Meta and X, never "not available".
    expect(out).not.toContain("TikTok ads aren&#x27;t in Peakhour yet");
    expect(out).not.toContain("Not available yet");
    expect(out).not.toContain('data-state="unavailable"');
    expect(newCampaignOptions([live("google_ads")]).find((o) => o.key === "tiktok")?.state).toBe("connect");
    expect(newCampaignOptions([live("tiktok_ads")]).find((o) => o.key === "tiktok")?.state).toBe("connected");
    expect(out).toContain("Nothing spends until you turn it on: campaigns are saved paused, LinkedIn boosts as drafts. No Growth setup needed.");
  });

  it("with no rows and no error (not loaded) says nothing about connections", () => {
    const out = renderToStaticMarkup(<NewCampaignMenuBody options={undefined} />);
    expect(out).not.toContain("couldn");
    expect(out).not.toContain("Not connected");
  });

  it("on an error says the connections could not be read, and never says not connected", () => {
    const out = renderToStaticMarkup(<NewCampaignMenuBody options={undefined} error />);
    expect(out).toContain("couldn&#x27;t read your connections");
    expect(out).not.toContain("Not connected");
    expect(out).not.toContain("Connect<");
    expect(out).toContain("No Growth setup needed");
  });
});
