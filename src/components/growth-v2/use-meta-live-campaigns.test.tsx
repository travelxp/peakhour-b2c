// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** RV-B4: only the ad accounts THIS business enabled are read; with an agency login the others hold other clients' campaigns. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ listAdAccounts: vi.fn(), listCampaigns: vi.fn(), insights: vi.fn() }));
vi.mock("@/lib/api/meta-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/meta-ads")>()), metaAdsApi: { listAdAccounts: (...a: unknown[]) => h.listAdAccounts(...a), listCampaigns: (...a: unknown[]) => h.listCampaigns(...a), insights: (...a: unknown[]) => h.insights(...a) } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "B1" } }) }));

const { useMetaLiveCampaigns } = await import("./use-meta-live-campaigns");
let root: Root | undefined;
function Probe() {
  const r = useMetaLiveCampaigns(true, [], "2026-12-01", "2026-12-14");
  return <output data-rows={JSON.stringify(r.rows.map((x) => x.name))} data-accounts={JSON.stringify(r.accounts.map((a) => a.id))} />;
}
const camp = (id: string, name: string) => ({ id, name, status: "ACTIVE", objective: "x", createdTime: "", updatedTime: "", onRecord: false });

beforeEach(() => {
  h.listAdAccounts.mockReset().mockResolvedValue({
    accounts: [{ id: "act_1", name: "Mine", accountId: "1", currency: "INR", timezone: "Asia/Kolkata", accountStatus: 1 }, { id: "act_2", name: "Another client", accountId: "2", currency: "INR", timezone: "Asia/Kolkata", accountStatus: 1 }],
    enabledAccounts: [{ id: "act_1" }], enabledIds: ["act_1"], defaultId: "act_1",
  });
  h.listCampaigns.mockReset().mockImplementation(async (id: string) => ({ campaigns: id === "act_1" ? [camp("c1", "Mine one")] : [camp("c2", "Their campaign")], truncated: false }));
  h.insights.mockReset().mockResolvedValue([]);
});
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("useMetaLiveCampaigns", () => {
  it("★an ad account the business has not enabled is never read, and none of its campaigns appear", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(h.listCampaigns.mock.calls.map((c) => c[0])).toEqual(["act_1"]);
    const o = document.querySelector("output")!;
    expect(JSON.parse(o.getAttribute("data-rows")!)).toEqual(["Mine one"]);
    expect(JSON.parse(o.getAttribute("data-accounts")!)).toEqual(["act_1"]);
    expect(JSON.stringify(h.insights.mock.calls)).not.toContain("c2");
  });
});
