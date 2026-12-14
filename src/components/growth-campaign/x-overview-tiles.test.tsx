// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ analytics: vi.fn() }));
vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, api: { get: async () => ({}) } }));
vi.mock("@/lib/api/x-ads", () => ({ xAdsApi: { analytics: (...a: unknown[]) => h.analytics(...a) } }));

const { XEngagementTiles, useXAnalytics } = await import("./x-overview-tiles");

function Probe({ channel, account }: { channel: string; account?: string }) {
  const read = useXAnalytics(channel, account, "c1", "2026-11-10", "2026-12-07");
  return <div><XEngagementTiles read={read} money={(n) => `$${n}`} windowLabel="Last 28 days" /></div>;
}
let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });
async function mount(props: { channel: string; account?: string }) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><Probe {...props} /></QueryClientProvider>); });
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return document.body.textContent ?? "";
}

describe("X Overview engagement tiles", () => {
  it("reads X's analytics for the campaign and the chosen window, and shows engagements and the cost of one", async () => {
    h.analytics.mockResolvedValue([{ id: "c1", impressions: 1000, engagements: 25, clicks: 10, spend: 50, retweets: 0, likes: 0, replies: 0 }]);
    const text = await mount({ channel: "x", account: "a1" });
    expect(h.analytics).toHaveBeenCalledWith({ accountId: "a1", campaignIds: ["c1"], startDate: "2026-11-10", endDate: "2026-12-07" });
    expect(text).toContain("Engagements");
    expect(text).toContain("25");
    expect(text).toContain("$2");
  });
  it("says why when X reports nothing, never 0, and asks nothing for another channel", async () => {
    h.analytics.mockResolvedValue([]);
    expect(await mount({ channel: "x", account: "a1" })).toContain("X reports no figures for this window");
    h.analytics.mockClear();
    act(() => root?.unmount());
    await mount({ channel: "meta", account: "a1" });
    expect(h.analytics).not.toHaveBeenCalled();
  });
  it("says so when the read fails", async () => {
    h.analytics.mockRejectedValue(new Error("x"));
    expect(await mount({ channel: "x", account: "a1" })).toContain("X did not answer just now");
  });
});
