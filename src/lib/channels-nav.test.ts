import { describe, expect, it } from "vitest";
import { channelHealth, connectedProviders } from "@/lib/channels-nav";
import type { ContentHubIntegration } from "@/lib/nav-queries";

// A Facebook login that holds one Page and nothing else: Instagram and WhatsApp arrive as capability rows that copy the parent's status "active".
const fbOnly = (status = "active"): ContentHubIntegration[] => [
  { provider: "facebook", connected: true, status, account: { extra: { pages: [{ pageId: "1" }] } } } as ContentHubIntegration,
  { provider: "linkedin_content", connected: false, status: "disconnected" } as ContentHubIntegration,
];

describe("which channels the sidebar and each page treat as connected", () => {
  it("a Facebook-only login lists Facebook, and not Instagram or WhatsApp", () => {
    const set = connectedProviders(fbOnly());
    expect(set.has("facebook_pages")).toBe(true);
    expect(set.has("instagram")).toBe(false);
    expect(set.has("whatsapp")).toBe(false);
    expect(channelHealth(fbOnly(), "facebook_pages")).toBe("ok");
    expect(channelHealth(fbOnly(), "instagram")).toBe("none");
  });

  it("a recoverable status is broken (listed, and the page says reconnect), never an active row that is not connected", () => {
    const rows = fbOnly("needs_reauth").map((r) => (r.provider === "facebook" ? { ...r, connected: false } : r));
    expect(channelHealth(rows, "facebook_pages")).toBe("broken");
    expect(connectedProviders(rows).has("facebook_pages")).toBe(true);
    expect(channelHealth(fbOnly(), "linkedin_content")).toBe("none");
  });
});
