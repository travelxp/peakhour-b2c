// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ listCampaigns: vi.fn(), listFunding: vi.fn() }));
vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, api: { get: async () => ({}) } }));
vi.mock("@/lib/api/x-ads", () => ({
  xAdsApi: {
    listAccounts: async () => ({ accounts: [{ id: "a1", name: "Mine" }, { id: "a2", name: "Not enabled" }], enabledIds: ["a1"], defaultId: "a1" }),
    listCampaigns: (...a: unknown[]) => h.listCampaigns(...a),
    listFundingInstruments: (...a: unknown[]) => h.listFunding(...a),
  },
}));

const { useXOutsideCampaigns } = await import("./use-x-outside-campaigns");
const out: { rows: Array<{ id: string }>; failed: boolean } = { rows: [], failed: false };
function Probe({ connected }: { connected: boolean }) { Object.assign(out, useXOutsideCampaigns(connected)); return null; }
let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; });
async function mount(connected: boolean) {
  root = createRoot(document.createElement("div"));
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><Probe connected={connected} /></QueryClientProvider>); });
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe("useXOutsideCampaigns", () => {
  it("★reads campaigns and funding only for accounts the business enabled, once each", async () => {
    // Whatever the other account would answer, none of it may appear: it must never be asked.
    h.listCampaigns.mockImplementation(async (acct: string) => [{ id: acct === "a1" ? "9" : "99", name: acct === "a1" ? "Outside" : "Another client", status: "PAUSED", dailyBudgetAmountLocalMicro: 1_000_000, fundingInstrumentId: "f", onRecord: false }]);
    h.listFunding.mockResolvedValue([{ id: "f", currency: "USD", description: "Visa", status: "ACTIVE", type: "CC" }]);
    await mount(true);
    expect(h.listCampaigns.mock.calls).toEqual([["a1"]]);
    expect(h.listFunding.mock.calls).toEqual([["a1"]]);
    expect(out.rows.map((r) => r.id)).toEqual(["9"]);
    expect(JSON.stringify(out.rows)).not.toContain("Another client");
  });
  it("reads nothing when X is not connected", async () => {
    h.listCampaigns.mockClear();
    await mount(false);
    expect(h.listCampaigns).not.toHaveBeenCalled();
  });
});
