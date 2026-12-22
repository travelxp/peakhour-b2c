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
  role: { value: "owner" },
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
  useOptionalAuth: () => ({ business: { _id: "b1", name: "Table Story" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: h.role.value }] }),
}));
vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(async () => ({ integrations: [] })) },
  ApiError: class ApiError extends Error {
    constructor(public code: string, message: string, public status: number) {
      super(message);
    }
  },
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

const { ApiError } = await import("@/lib/api");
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
  h.role.value = "owner";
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

  it("never offers or reads an account the business has not enabled", async () => {
    h.search.value = `customer=${OTHER.id}`;
    await mount(<GoogleCallouts />);
    // The unticked account in the address falls back to the business's own.
    expect(h.listCallouts).toHaveBeenCalledTimes(1);
    expect(h.listCallouts).toHaveBeenCalledWith(INDIA.id);
    expect(h.listCallouts).not.toHaveBeenCalledWith(OTHER.id);
    expect(container.textContent).not.toContain("Other Biz");
    expect(container.textContent).toContain("Enable more in Connected accounts");
  });

  const type = async (value: string) => {
    const input = container.querySelector("input[placeholder='Free UK delivery']") as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("adds a callout after the check", async () => {
    h.addCallout.mockResolvedValue({ created: true, callout: { ...callout, text: "Free UK delivery" } });
    await mount(<GoogleCallouts />);
    await type("Free UK delivery");
    await act(async () => button("Check and add")!.click());
    await settle();
    expect(h.addCallout).toHaveBeenCalledWith(INDIA.id, "Free UK delivery", false);
  });

  it("says the policy warning, then Add anyway sends acceptWarning", async () => {
    h.addCallout.mockRejectedValueOnce(new ApiError("CALLOUT_POLICY_WARNING", "Google may limit this wording.", 409)).mockResolvedValueOnce({ created: true, callout });
    await mount(<GoogleCallouts />);
    await type("Best in Kerala");
    await act(async () => button("Check and add")!.click());
    await settle();
    expect(container.textContent).toContain("Google may limit this wording.");
    await act(async () => button("Add anyway")!.click());
    await settle();
    expect(h.addCallout).toHaveBeenLastCalledWith(INDIA.id, "Best in Kerala", true);
  });

  it("an add the api could not confirm is a warning that it may exist", async () => {
    h.addCallout.mockRejectedValue(new ApiError("CALLOUT_UNCONFIRMED", "We could not confirm it was added; check the list.", 502));
    await mount(<GoogleCallouts />);
    await type("Free returns");
    await act(async () => button("Check and add")!.click());
    await settle();
    const msg = [...container.querySelectorAll("p")].find((p) => p.textContent?.includes("could not confirm"));
    expect(msg?.className).toContain("warning");
  });

  it("a viewer cannot add or remove", async () => {
    h.role.value = "viewer";
    await mount(<GoogleCallouts />);
    expect(container.querySelector("fieldset")!.disabled).toBe(true);
    expect(container.textContent).toContain("Viewers can't change callouts");
  });
});

describe("Google reports", () => {
  const report = { range: { from: "2026-11-14", to: "2026-12-13", custom: false }, truncated: false, rows: [{ currencyCode: "INR", clicks: 5, impressions: 100, costMicros: 12_000_000, conversions: 1, allConversions: 1 }] };

  it("reads only the table on screen and over the page window", async () => {
    h.getReport.mockResolvedValue(report);
    await mount(<GoogleReportsView />);
    expect(h.getReport).toHaveBeenCalledTimes(1);
    // the page opens on Keywords, where the money goes
    expect(h.getReport).toHaveBeenCalledWith("keywords", INDIA.id, { from: expect.any(String), to: expect.any(String) });
    expect(container.textContent).toContain("Google Ads reports");
    expect(container.textContent).toContain("Clicks");
  });

  it("offers every report the old panel did and reads the one chosen", async () => {
    h.getReport.mockResolvedValue({ ...report, rows: [] });
    await mount(<GoogleReportsView />);
    for (const label of ["Whole account", "Campaigns", "Ads", "Keywords", "What people searched", "Shared bidding"]) expect(button(label), label).toBeTruthy();
    await act(async () => button("What people searched")!.click());
    await settle();
    expect(h.getReport).toHaveBeenLastCalledWith("search-terms", INDIA.id, expect.anything());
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

  it("a custom window sends its own days", async () => {
    h.search.value = "window=custom&from=2026-11-01&to=2026-11-20";
    h.getReport.mockResolvedValue(report);
    await mount(<GoogleReportsView />);
    expect(h.getReport).toHaveBeenCalledWith("keywords", INDIA.id, { from: "2026-11-01", to: "2026-11-20" });
  });

  it("with two enabled accounts, switching accounts changes the address and the request", async () => {
    const UK = { id: "2222222222", name: "UK Store", currencyCode: "GBP", testAccount: false };
    h.listAdAccounts.mockResolvedValue({ adAccounts: [INDIA, UK, OTHER], enabledIds: [INDIA.id, UK.id], defaultId: INDIA.id });
    h.getReport.mockResolvedValue(report);
    await mount(<GoogleReportsView />);
    const trigger = container.querySelector("[aria-label='Google Ads account']") as HTMLElement;
    expect(trigger).toBeTruthy();
    await act(async () => {
      trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }));
    });
    const options = [...document.querySelectorAll("[role=option]")].map((o) => o.textContent);
    expect(options.join("|")).toContain("UK Store");
    expect(options.join("|")).not.toContain("Other Biz");
    await act(async () => ([...document.querySelectorAll("[role=option]")].find((o) => o.textContent?.includes("UK Store")) as HTMLElement).click());
    expect(h.replace.mock.calls.at(-1)![0]).toContain(`customer=${UK.id}`);
    // The address now names the second account: the next read is for it, never for the login's other one.
    act(() => root.unmount());
    root = createRoot(container);
    h.search.value = `customer=${UK.id}`;
    await mount(<GoogleReportsView />);
    expect(h.getReport).toHaveBeenLastCalledWith("keywords", UK.id, expect.anything());
    expect(h.getReport).not.toHaveBeenCalledWith(expect.anything(), OTHER.id, expect.anything());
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
