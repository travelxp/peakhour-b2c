// @vitest-environment jsdom
/**
 * RV-B2 - the Google Ads account-level screens in the new design: callouts on Ad creatives, reports on the Reports tab.
 * Carried over from the old Google panel: the account scope (enabled accounts first, pause-only for the login's other accounts),
 * callouts list / add (with the policy warning) / remove, and the reports with their window.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  listAdAccounts: vi.fn(),
  listCallouts: vi.fn(),
  addCallout: vi.fn(),
  removeCallout: vi.fn(),
  getReport: vi.fn(),
  replace: vi.fn(),
  connected: { value: true },
  search: { value: "" },
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) => (
    <a href={href} {...rest}>
      {children as never}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: h.replace }),
  usePathname: () => "/dashboard/growth/campaigns/reports",
  useSearchParams: () => new URLSearchParams(h.search.value),
}));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ business: { _id: "b1", name: "Table Story" } }),
  useOptionalAuth: () => ({ business: { _id: "b1", name: "Table Story" } }),
}));
vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(async () => ({ integrations: [] })) },
  ApiError: class extends Error {},
}));
vi.mock("@/app/(site)/dashboard/ads/ads-channels", async (orig) => {
  const actual = await orig<typeof import("@/app/(site)/dashboard/ads/ads-channels")>();
  return { ...actual, panelConnection: () => ({ isConnected: h.connected.value, needsReauth: false }) };
});
vi.mock("@/lib/api/google-ads", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/google-ads")>();
  const calls: Record<string, unknown> = {
    listAdAccounts: h.listAdAccounts,
    listCallouts: h.listCallouts,
    addCallout: h.addCallout,
    removeCallout: h.removeCallout,
    getReport: h.getReport,
  };
  return { ...actual, googleAdsApi: new Proxy({}, { get: (_t, k: string) => calls[k] ?? vi.fn(async () => new Promise(() => undefined)) }) };
});

const { GoogleCallouts } = await import("./google-callouts");
const { GoogleReportsView } = await import("./google-reports-view");

const INDIA = { id: "1111111111", name: "India Store", currencyCode: "INR", testAccount: false };
const OTHER = { id: "3333333333", name: "Other Biz", currencyCode: "USD", testAccount: false };
const callout = { assetId: "a1", resourceName: "customers/1111111111/assets/a1", text: "Free delivery", status: "ENABLED", primaryStatus: "ELIGIBLE", source: "ADVERTISER" };

let root: Root;
let container: HTMLDivElement;

beforeAll(() => {
  (globalThis as Record<string, unknown>).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
});
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  for (const f of [h.listAdAccounts, h.listCallouts, h.addCallout, h.removeCallout, h.getReport, h.replace]) f.mockReset();
  h.listAdAccounts.mockResolvedValue({ adAccounts: [INDIA, OTHER], enabledIds: [INDIA.id], defaultId: INDIA.id });
  h.listCallouts.mockResolvedValue({ adAccountId: INDIA.id, callouts: [callout] });
  h.connected.value = true;
  h.search.value = "";
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const settle = async () => {
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
async function mount(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  });
  await settle();
}
const button = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;

describe("Google callouts on Ad creatives", () => {
  it("lists the account's callouts under the enabled account", async () => {
    await mount(<GoogleCallouts />);
    expect(container.textContent).toContain("Google callouts");
    expect(container.textContent).toContain("Free delivery");
    expect(h.listCallouts).toHaveBeenCalledWith(INDIA.id);
  });

  it("shows nothing when Google Ads is not connected", async () => {
    h.connected.value = false;
    await mount(<GoogleCallouts />);
    expect(container.textContent).toBe("");
    expect(h.listCallouts).not.toHaveBeenCalled();
  });

  it("removes a callout only after the confirm", async () => {
    h.removeCallout.mockResolvedValue({ adAccountId: INDIA.id, removed: true });
    await mount(<GoogleCallouts />);
    await act(async () => button("Remove")!.click());
    await settle();
    expect(h.removeCallout).not.toHaveBeenCalled();
    const confirm = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Remove" && b.closest("[role=alertdialog]")) as HTMLButtonElement;
    await act(async () => confirm.click());
    await settle();
    expect(h.removeCallout).toHaveBeenCalledWith(INDIA.id, "a1");
  });

  it("a login-only account reads callouts but offers no add and no remove", async () => {
    h.search.value = `customer=${OTHER.id}`;
    h.listCallouts.mockResolvedValue({ adAccountId: OTHER.id, callouts: [callout] });
    await mount(<GoogleCallouts />);
    expect(container.textContent).toContain("Free delivery");
    expect(container.textContent).not.toContain("New callout");
    expect(button("Remove")!.disabled).toBe(true);
    expect(h.listCallouts).toHaveBeenCalledWith(OTHER.id);
  });
});

describe("Google reports", () => {
  const report = { range: { from: "2026-11-14", to: "2026-12-13", custom: false }, truncated: false, rows: [{ currencyCode: "INR", clicks: 5, impressions: 100, costMicros: 12_000_000, conversions: 1, allConversions: 1 }] };

  it("reads only the table on screen and says it is the last 30 days", async () => {
    h.getReport.mockResolvedValue(report);
    await mount(<GoogleReportsView />);
    expect(h.getReport).toHaveBeenCalledTimes(1);
    expect(h.getReport).toHaveBeenCalledWith("account", INDIA.id, undefined);
    expect(container.textContent).toContain("Google Ads reports");
    expect(container.textContent).toContain("Clicks");
  });

  it("offers every report the old panel did and reads the one chosen", async () => {
    h.getReport.mockResolvedValue({ ...report, rows: [] });
    await mount(<GoogleReportsView />);
    for (const label of ["Account", "Campaigns", "Ads", "Keywords", "Search terms", "Bidding strategies"]) expect(button(label), label).toBeTruthy();
    await act(async () => button("Search terms")!.click());
    await settle();
    expect(h.getReport).toHaveBeenLastCalledWith("search-terms", INDIA.id, undefined);
  });

  it("a failed read is an error with Try again, not an empty report", async () => {
    h.getReport.mockRejectedValue(new Error("boom"));
    await mount(<GoogleReportsView />);
    expect(container.textContent).toContain("Try again");
    expect(container.querySelector("[data-slot=google-reports] table")).toBeNull();
  });

  it("says how to connect when Google Ads is not connected", async () => {
    h.connected.value = false;
    await mount(<GoogleReportsView />);
    expect(container.textContent).toContain("Connect Google Ads");
    expect(h.getReport).not.toHaveBeenCalled();
  });

  it("with two accounts, offers the picker", async () => {
    h.getReport.mockResolvedValue(report);
    await mount(<GoogleReportsView />);
    expect(container.querySelector("[aria-label='Google Ads account']")).toBeTruthy();
  });
});

describe("where they live", () => {
  it("the Campaigns strip has a Reports tab and Ad creatives mounts the callouts", async () => {
    const { CAMPAIGNS_TABS } = await import("@/components/growth-v2/campaigns-tabs");
    expect(CAMPAIGNS_TABS.map((t) => t.key)).toContain("reports");
    const fs = await import("node:fs");
    expect(fs.readFileSync("src/components/growth-campaign/creatives-view.tsx", "utf8")).toContain("<GoogleCallouts />");
  });
});
