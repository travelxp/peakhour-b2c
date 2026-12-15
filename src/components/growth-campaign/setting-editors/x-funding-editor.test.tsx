// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const h = vi.hoisted(() => ({
  accounts: { accounts: [{ id: "a1", name: "Shop", timezone: "UTC", approvalStatus: "ACCEPTED" }], enabledIds: ["a1"], defaultId: "a1" } as unknown,
  funding: [{ id: "f1", type: "CREDIT_CARD", currency: "usd", description: "Visa 4242", status: "ACTIVE" }, { id: "f2", type: "CREDIT_CARD", currency: "USD", description: "Old card", status: "PAUSED" }] as unknown[],
  listFunding: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, newActionKey: () => ({}), api: { get: async () => ({}) } }));
vi.mock("@/lib/api/x-ads", () => ({ xAdsApi: { listAccounts: async () => h.accounts, listFundingInstruments: (...a: unknown[]) => { h.listFunding(...a); return Promise.resolve(h.funding); } } }));

// ui-sdk's select is not under test here: a plain select that lists the items it is given stands in for it.
vi.mock("./parts", () => ({
  AGENT_CHANNEL: { x: "X" },
  SMALL_BTN_CLS: "",
  controlName: (c: string, r: { label: string }) => `${c} ${r.label}`,
  ChoiceSelect: ({ label, items, value, disabled }: { label: string; items: Array<{ value: string; label: string }>; value: string | null; disabled?: boolean }) => (
    <select aria-label={label} value={value ?? ""} disabled={disabled} onChange={() => undefined}>{items.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}</select>
  ),
}));

const { SettingEditor } = await import("./index");
type SettingRow = import("@/lib/channel-settings-spec").SettingRow;

const funding: SettingRow = { key: "funding", type: "text", label: "Funding source", group: "Campaign", default: null, startText: "Your only active payment method on X", availability: "editable", flags: [], editableLive: false };
let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

async function mount(value: string | undefined, onChange = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={qc}><SettingEditor row={funding} channel="x" value={value} onChange={onChange} /></QueryClientProvider>); });
  for (let i = 0; i < 40; i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return onChange;
}

describe("X funding source editor", () => {
  it("offers the business's default ad account's active payment methods, named with their currency, and never a paused one", async () => {
    await mount(undefined);
    expect(h.listFunding).toHaveBeenCalledWith("a1");
    const options = [...document.querySelectorAll("option")].map((o) => o.textContent);
    expect(options).toEqual(["Visa 4242 (USD)"]);
  });

  it("says so, with the way out, when the account has no active payment method", async () => {
    h.funding = [{ id: "f2", type: "CREDIT_CARD", currency: "USD", description: "Old card", status: "PAUSED" }];
    await mount(undefined);
    expect(document.body.textContent).toContain("no active payment method");
    expect(document.querySelector("a[href='https://ads.x.com']")).not.toBeNull();
  });

  it("names a saved choice the account no longer holds", async () => {
    h.funding = [{ id: "f1", type: "CREDIT_CARD", currency: "USD", description: "Visa 4242", status: "ACTIVE" }];
    await mount("gone");
    expect(document.body.textContent).toContain("not on this X ad account any more");
  });
});
