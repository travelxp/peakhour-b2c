// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ currency: "USD" }));
vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, api: { get: async () => ({}) } }));
vi.mock("@/lib/api/x-ads", () => ({
  xAdsApi: {
    listAccounts: async () => ({ accounts: [{ id: "a1", name: "Shop" }], enabledIds: ["a1"], defaultId: "a1" }),
    listFundingInstruments: async () => [{ id: "f1", currency: h.currency, description: "Visa", status: "ACTIVE" }],
    budgetInPlanCurrency: async () => ({ planCurrency: "INR", planAmount: 83 }),
  },
}));

const { XBudgetHint } = await import("./x-budget-hint");
let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });
const plan = { currency: "INR", startDate: "2026-12-01", endDate: "2026-12-10", apps: { x: { on: true } }, budget: 24900, channelSettings: {} } as never;
async function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><XBudgetHint plan={plan} /></QueryClientProvider>); });
  for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return document.body.textContent ?? "";
}

describe("X budget hint on the plan's budget row", () => {
  it("shows the two amounts a day when the payment method bills in another currency than the plan", async () => {
    h.currency = "USD";
    const t = await mount();
    expect(t).toContain("a day (about");
    expect(t).toContain("bills in USD");
  });
  it("says nothing when the currencies match", async () => {
    h.currency = "INR";
    expect(await mount()).toBe("");
  });
});
