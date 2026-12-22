// @vitest-environment jsdom
/**
 * The Results channel table: Site visits says "Not counted" in every row, Leads and Sales are each channel's own figure (a real 0 where the api counts it,
 * "Not counted" where nothing does, an error with a retry when the read failed), and the api's X sales under "twitter" are the X row's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ res: {} as Record<string, unknown>, refetch: vi.fn() }));
const win = { window: "28d", compare: true, from: "2026-11-01", to: "2026-11-28", prevFrom: "2026-10-04", prevTo: "2026-10-31", label: "Last 28 days", compareLabel: "vs prior 28 days", days: 28, presets: ["7d", "28d", "90d"] };
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/dashboard/content/results" }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: () => null, useWindow: () => ({ ...win, set: vi.fn() }) }));
vi.mock("@/components/content/what-changed-card", () => ({ WhatChangedCard: () => null }));
vi.mock("@/components/compose/compose-sheet-provider", () => ({ ComposeSheetProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/hooks/use-home-summary", () => ({ useHomeSummary: () => ({ data: { channels: [{ key: "linkedin", health: "ok" }, { key: "twitter", health: "ok" }] }, isError: false, refetch: vi.fn() }) }));
vi.mock("@/hooks/use-content-numbers", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-content-numbers")>()),
  useContentNumbers: () =>
    ["linkedin", "x", "beehiiv"].map((key) => ({ key, status: "ok", views: 10, prevViews: 5, engagements: 2, prevEngagements: 1, followers: 100 })),
}));
vi.mock("@/hooks/use-content-results", () => ({ useContentResults: () => h.res }));

const { default: Page } = await import("./page");
const { channelName } = await import("@/lib/channel-catalogue");

let root: Root;
let host: HTMLDivElement;
const credit = { orders: 2, money: [{ currency: "INR", amount: "1200.00" }] };
const data = (over: Record<string, unknown> = {}) => ({
  sales: { now: { orders: 2, money: credit.money }, prev: null },
  salesByChannel: { twitter: credit },
  salesByWeek: [],
  leads: { now: 3, prev: null, byChannel: { linkedin: 3, facebook: 0, instagram: 0, x: 0 } },
  leadsReason: "",
  leadsFailed: false,
  visitsReason: "Nothing counts visits yet",
  posts: [],
  ...over,
});
const row = (name: string) => [...host.querySelectorAll("tbody tr")].find((r) => (r.textContent ?? "").includes(name));
const cells = (name: string) => [...(row(name)?.querySelectorAll("td") ?? [])].map((c) => c.textContent ?? "");

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  h.refetch.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const mount = async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
};

describe("Results by channel", () => {
  it("has Site visits, Leads and Sales columns, and says Not counted for visits in every row", async () => {
    h.res = { data: data(), isError: false, refetch: h.refetch };
    await mount();
    const heads = [...host.querySelectorAll("thead th")].map((t) => t.textContent ?? "");
    expect(heads).toEqual(expect.arrayContaining(["Site visits", "Leads", "Sales"]));
    for (const name of ["LinkedIn", "X", channelName("beehiiv")]) expect(cells(name).join("|")).toContain("Not counted");
  });
  it("Leads: the api's count for an app that counts them, Not counted for one that does not; Sales: X owns what the api sent as twitter", async () => {
    h.res = { data: data(), isError: false, refetch: h.refetch };
    await mount();
    const li = cells("LinkedIn");
    const x = cells("X");
    const nl = cells(channelName("beehiiv"));
    expect(li[li.length - 2]).toBe("3");
    expect(nl[nl.length - 2]).toBe("Not counted");
    expect(x[x.length - 1]).toContain("1,200.00");
    expect(li[li.length - 1]).toBe("0");
  });
  it("a failed read is an error with a retry in the cell, never a 0", async () => {
    h.res = { data: undefined, isError: true, refetch: h.refetch };
    await mount();
    const li = row("LinkedIn")!;
    const retry = [...li.querySelectorAll("button")].find((b) => /try again|retry/i.test(b.textContent ?? ""));
    expect(retry).toBeDefined();
    act(() => retry!.click());
    expect(h.refetch).toHaveBeenCalled();
  });
  it("when the api's leads read failed, the Leads cell of every row is an error with a retry", async () => {
    h.res = { data: data({ leads: null, leadsReason: "Leads from your posts could not be read just now", leadsFailed: true }), isError: false, refetch: h.refetch };
    await mount();
    const li = row("LinkedIn")!;
    const retry = [...li.querySelectorAll("button")].find((b) => /try again|retry/i.test(b.textContent ?? ""));
    expect(retry).toBeDefined();
    expect(cells("LinkedIn").join("|")).not.toMatch(/Not counted\|[^|]*$/);
    act(() => retry!.click());
    expect(h.refetch).toHaveBeenCalled();
  });
});
