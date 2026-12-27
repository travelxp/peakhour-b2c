// @vitest-environment jsdom
/**
 * CAMPLIST: the Campaigns table as drawn: Campaign, Channel, Goal, Status, Ad spend, Sales, Orders, Return, Cost per result, one unit per column, a Total row over
 * the window, and ad spend by channel with its return. A lead campaign is counted in leads, never a made-up return or a 0 in sales.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  drafts: [] as unknown[],
  draftsError: false,
  search: "",
  started: [] as unknown[],
  channels: { data: undefined as unknown, isError: false, refetch: vi.fn() },
  integrations: vi.fn(),
  metaAccounts: vi.fn(),
  metaCampaigns: vi.fn(),
  googleCampaigns: vi.fn(),
  linkedinCampaigns: vi.fn(),
  xAccounts: vi.fn(),
  xCampaigns: vi.fn(),
  tiktokCampaigns: vi.fn(),
}));

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz-1" } }), useOptionalAuth: () => ({ business: { _id: "biz-1" } }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/growth/campaigns", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(h.search) }));
vi.mock("@/lib/api/growth-v2", async (orig) => ({ ...(await orig<typeof import("@/lib/api/growth-v2")>()), useGrowthV2Channels: () => h.channels }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: (url: string) => (url === "/v1/integrations" ? h.integrations() : Promise.reject(new Error(`unexpected ${url}`))) } }));
vi.mock("@/lib/api/meta-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/meta-ads")>()), metaAdsApi: { listAdAccounts: h.metaAccounts, listCampaigns: h.metaCampaigns, insights: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/lib/api/google-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/google-ads")>()), googleAdsApi: { listCampaigns: h.googleCampaigns } }));
vi.mock("@/lib/api/linkedin-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/linkedin-ads")>()), linkedInAdsApi: { managedCampaigns: h.linkedinCampaigns } }));
vi.mock("@/lib/api/x-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/x-ads")>()), xAdsApi: { listAccounts: h.xAccounts, listCampaigns: h.xCampaigns } }));
vi.mock("@/lib/api/tiktok-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/tiktok-ads")>()), tiktokAdsApi: { listCampaigns: h.tiktokCampaigns } }));
vi.mock("@/components/integrations/oauth-connect-result", () => ({ OAuthConnectResult: () => null }));
vi.mock("@/components/ads/advertising-declaration-section", () => ({ AdvertisingDeclarationSection: () => null }));
vi.mock("@/components/growth-campaign/linkedin-campaign-parts", () => ({ LinkedInCampaignsNotice: () => null }));
vi.mock("@/components/growth-campaign/use-plan-drafts", () => ({ useStartedPlans: () => ({ plans: h.started }), usePlanDrafts: () => ({ drafts: h.drafts, ready: true, isError: h.draftsError, refetch: vi.fn() }) }));
vi.mock("./campaigns-tabs", () => ({ CampaignsTabs: ({ counts }: { counts?: Record<string, unknown> }) => <nav data-slot="tabs-strip" data-counts={JSON.stringify(counts ?? null)} /> }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata" }));
vi.mock("./lead-form-card", () => ({ LeadFormCard: () => <section data-testid="lead-form-card">LEAD-FORM-CARD</section> }));

const { CampaignsScreen } = await import("./campaigns-screen");

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.drafts = [];
  h.draftsError = false;
  h.search = "";
  h.started = [];
  h.channels = { data: undefined, isError: false, refetch: vi.fn() };
  h.integrations.mockReset().mockResolvedValue({ integrations: [] });
  for (const f of [h.metaAccounts, h.metaCampaigns, h.googleCampaigns, h.linkedinCampaigns, h.xAccounts, h.xCampaigns, h.tiktokCampaigns]) f.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <CampaignsScreen />
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return client;
}


const money = (value: number) => ({ value, currency: "INR" });
const camp = (over: Record<string, unknown>) => ({ id: "c", platform: "google_ads", name: "Campaign", status: "active", dailyBudget: money(500), spend: money(1000), outcomes: { absent: "credit_is_per_channel" }, efficiency: { absent: "credit_is_per_channel" }, sales: { absent: "channel_runs_several_campaigns" }, ...over });
const DATA = {
  window: { key: "28d", from: "2026-11-03", to: "2026-12-01", days: 28 },
  outcome: { kind: "sales", label: "orders", optimizeFor: "count" },
  basis: "b",
  totals: { spend: money(58000), outcomes: { value: 118 }, efficiency: { value: 492 }, sales: money(192400), orders: { value: 118 }, roas: { value: 3.3 }, costPerOrder: { value: 492 } },
  efficiency: { metric: "cost_per_outcome", target: { value: 450 } },
  health: [
    { platform: "google_ads", state: "healthy", spend: money(14000), outcomes: { value: 36 }, efficiency: { value: 388 }, sales: money(56000), orders: { value: 36 }, roas: { value: 4 } },
    { platform: "linkedin", state: "healthy", spend: money(8000), outcomes: { value: 10 }, efficiency: { value: 800 }, sales: money(17600), orders: { value: 10 }, roas: { value: 2.2 } },
  ],
  bubbles: [],
  shareByWeek: [],
  pacing: { spentThisMonth: money(58000), monthlyCeiling: money(100000), daysLeft: 3 },
  campaignsBasis: "basis",
  campaigns: [
    camp({ id: "g1", name: "Search · buy cardamom", platformCampaignId: "g1", goal: { key: "orders", label: "More orders" }, spend: money(8600), sales: money(36900), orders: { value: 22 }, roas: { value: 4.3 }, costPerOrder: { value: 391 } }),
    camp({ id: "l1", platform: "linkedin", name: "Lead form: Corporate gifting", platformCampaignId: "l1", goal: { key: "leads", label: "More leads" }, spend: money(5500), sales: { absent: "goal_is_leads" }, orders: { absent: "goal_is_leads" }, roas: { absent: "goal_is_leads" }, costPerOrder: { absent: "goal_is_leads" }, leads: { value: 6 }, costPerLead: { value: 917 } }),
    camp({ id: "l2", platform: "linkedin", name: "Hampers for teams", platformCampaignId: "l2", status: "completed", endsOn: "2026-11-30", goal: { key: "orders", label: "More orders" }, spend: money(2500), sales: { absent: "channel_runs_several_campaigns" }, orders: { absent: "channel_runs_several_campaigns" }, roas: { absent: "channel_runs_several_campaigns" }, costPerOrder: { absent: "channel_runs_several_campaigns" } }),
  ],
};

describe("The Campaigns table, as drawn", () => {
  it("★headers in the drawn order, one unit per column, a lead campaign in leads, an ended campaign with its day", async () => {
    h.channels = { data: { data: DATA, preview: false }, isError: false, refetch: vi.fn() };
    await mount();
    const heads = [...container.querySelectorAll("thead th")].map((t) => t.textContent?.trim());
    expect(heads.slice(0, 9)).toEqual(["Campaign", "Channel", "Goal", "Status", "Ad spend", "Sales", "Orders", "Return", "Cost per result"]);
    const rows = [...container.querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent?.replace(/\s+/g, " ").trim()));
    const by = (name: string) => rows.find((r) => r[0]?.includes(name))!;
    expect(by("Search · buy cardamom").slice(2, 9)).toEqual(["More orders", "Running", "₹8,600", "₹36,900", "22", "4.3×", "₹391 / order"]);
    expect(by("Lead form").slice(2, 9)).toEqual(["More leads", "Running", "₹5,500", "leads, not sales", "6 leads", "n/a", "₹917 / lead"]);
    const ended = by("Hampers for teams");
    expect(ended[3]).toBe("Ended 30 Nov");
    // A campaign that shares its channel shows dashes, each saying why for a screen reader, never a 0.
    expect(ended[5]).toContain("–");
    expect(ended[5]).toContain("credited to the channel");
    expect(ended[5]).not.toMatch(/₹0|\b0\b/);
  });

  it("★the Total row is the whole business over the window, in the table", async () => {
    h.channels = { data: { data: DATA, preview: false }, isError: false, refetch: vi.fn() };
    await mount();
    const total = container.querySelector('[data-slot="breakdown-total"]');
    expect(total).not.toBeNull();
    const text = total!.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("Whole business");
    expect(text).toContain("3–30 Nov · 3 campaigns listed");
    for (const part of ["₹58,000", "₹1,92,400", "118", "3.3×", "₹492 / order"]) expect(text).toContain(part);
  });

  it("★Ad spend by channel shows the plan's own measure: a return only for a return plan, cost per result otherwise; More filters is always there", async () => {
    h.channels = { data: { data: { ...DATA, efficiency: { metric: "roas", target: { value: 3 } } }, preview: false }, isError: false, refetch: vi.fn() };
    await mount();
    const card = container.querySelector('[data-slot="spend-by-channel"]')!;
    expect(card.textContent).toContain("₹14,000 · 4.0×");
    expect(card.textContent).toContain("₹8,000 · 2.2×");
    expect([...container.querySelectorAll("button")].some((b) => b.textContent === "More filters")).toBe(true);
  });

  it("★a cost-per-result plan shows cost per result in each channel, never a return it did not ask for", async () => {
    h.channels = { data: { data: DATA, preview: false }, isError: false, refetch: vi.fn() };
    await mount();
    const card = container.querySelector('[data-slot="spend-by-channel"]')!;
    expect(card.textContent).toContain("₹14,000 · ₹388 / order");
    expect(card.textContent).not.toContain("4.0×");
  });

  it("★a bookings plan's table and Total row count bookings and cost per booking, not orders", async () => {
    const bookings = { ...DATA, outcome: { kind: "bookings", label: "bookings", optimizeFor: "count" }, totals: { ...DATA.totals, outcomes: { value: 41 }, efficiency: { value: 1400 } } };
    h.channels = { data: { data: bookings, preview: false }, isError: false, refetch: vi.fn() };
    await mount();
    const head = [...container.querySelectorAll("th")].map((t) => t.textContent);
    expect(head).toContain("Bookings");
    expect(head).not.toContain("Orders");
    const text = container.querySelector('[data-slot="breakdown-total"]')!.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("41");
    expect(text).toContain("₹1,400 / booking");
    expect(text).not.toContain("/ order");
  });

  it("★the number the other tabs show is published from the list, and not while the plans waiting for Start could not be read", async () => {
    h.channels = { data: { data: DATA, preview: false }, isError: false, refetch: vi.fn() };
    const ok = await mount();
    expect(ok.getQueriesData({ queryKey: ["growth-v2", "campaigns-tab-count"] }).map(([, v]) => v)).toEqual([3]);
    expect(container.querySelector('[data-slot="drafts-failed"]')).toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    h.draftsError = true;
    const bad = await mount();
    expect(bad.getQueriesData({ queryKey: ["growth-v2", "campaigns-tab-count"] })).toEqual([]);
    expect(container.querySelector('[data-slot="drafts-failed"]')!.textContent).toContain("could not be read");
  });

  it("★the tab number waits for the Meta and X reads and is not published when either failed", async () => {
    const withApps = { ...DATA, health: [...DATA.health, { platform: "meta", state: "healthy", spend: money(1), outcomes: { value: 1 }, efficiency: { value: 1 }, sales: money(1), orders: { value: 1 }, roas: { value: 1 } }, { platform: "x", state: "healthy", spend: money(1), outcomes: { value: 1 }, efficiency: { value: 1 }, sales: money(1), orders: { value: 1 }, roas: { value: 1 } }] };
    const counts = (c: QueryClient) => c.getQueriesData({ queryKey: ["growth-v2", "campaigns-tab-count"] });
    const again = async () => { act(() => root.unmount()); container.replaceChildren(); root = createRoot(container); };
    h.channels = { data: { data: withApps, preview: false }, isError: false, refetch: vi.fn() };
    h.metaAccounts.mockResolvedValue({ accounts: [], enabledIds: [], defaultId: null });
    h.xAccounts.mockResolvedValue({ accounts: [], enabledIds: [] });
    expect(counts(await mount()).map(([, v]) => v)).toEqual([3]);
    await again();
    h.metaAccounts.mockReset().mockRejectedValue(new Error("down"));
    expect(counts(await mount())).toEqual([]);
    await again();
    h.metaAccounts.mockReset().mockResolvedValue({ accounts: [], enabledIds: [], defaultId: null });
    h.xAccounts.mockReset().mockRejectedValue(new Error("down"));
    expect(counts(await mount())).toEqual([]);
    // still reading: nothing is published before the reads are done
    await again();
    h.xAccounts.mockReset().mockReturnValue(new Promise(() => undefined));
    expect(counts(await mount())).toEqual([]);
  });

  it("★the number is published under one window-free key, and only on the default window", async () => {
    h.channels = { data: { data: DATA, preview: false }, isError: false, refetch: vi.fn() };
    h.search = "window=7d";
    const week = await mount();
    expect(week.getQueriesData({ queryKey: ["growth-v2", "campaigns-tab-count"] })).toEqual([]);
    act(() => root.unmount());
    container.replaceChildren();
    root = createRoot(container);
    h.search = "";
    const def = await mount();
    expect(def.getQueriesData({ queryKey: ["growth-v2", "campaigns-tab-count"] })).toEqual([[["growth-v2", "campaigns-tab-count", "biz-1"], 3]]);
  });

  it("★a failed read on the Campaigns page shows no number even when a number was published before", async () => {
    h.channels = { data: { data: DATA, preview: false }, isError: false, refetch: vi.fn() };
    h.draftsError = true;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(["growth-v2", "campaigns-tab-count", "biz-1"], 9);
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <CampaignsScreen />
        </QueryClientProvider>,
      );
    });
    // the page tells its strip "no number" on purpose (null), over the 9 another visit published
    expect(JSON.parse(container.querySelector('[data-slot="tabs-strip"]')!.getAttribute("data-counts")!)).toEqual({ campaigns: null });
  });

  it("★a missing figure sorts last in BOTH directions: the one campaign with sales is first whether Sales is ascending or descending", async () => {
    h.channels = { data: { data: DATA, preview: false }, isError: false, refetch: vi.fn() };
    await mount();
    const header = [...container.querySelectorAll("thead th")].find((t) => t.textContent?.trim() === "Sales")!;
    const first = () => container.querySelector("tbody tr")?.textContent ?? "";
    const dirs: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      await act(async () => { (header.querySelector("button") as HTMLButtonElement).click(); });
      dirs.push(header.getAttribute("aria-sort") ?? "");
      expect(first()).toContain("Search · buy cardamom");
    }
    expect(new Set(dirs).size).toBe(2);
  });

  it("★'No campaigns match' is not said when the plans above hold every campaign", async () => {
    const grouped = { ...DATA, campaigns: DATA.campaigns.map((c) => ({ ...c, planId: "p1" })) };
    h.channels = { data: { data: grouped, preview: false }, isError: false, refetch: vi.fn() };
    h.started = [{ id: "p1", name: "Spring plan", status: "started", start: { channels: [] } }];
    await mount();
    expect(container.querySelector('[data-slot="plan-groups"]')).not.toBeNull();
    expect(container.textContent).not.toContain("No campaigns match");
    // with no plan and a filter that matches nothing it is still said
    act(() => root.unmount());
    container.replaceChildren();
    root = createRoot(container);
    h.started = [];
    h.channels = { data: { data: { ...DATA, campaigns: [] }, preview: false }, isError: false, refetch: vi.fn() };
    await mount();
    expect(container.textContent).toContain("No campaigns match");
  });

  it("a business with no Growth plan sees its campaigns with dashes that say why, not a 0", async () => {
    const none = { ...DATA, mandate: "none", totals: { spend: money(8600), outcomes: { absent: "no_growth_plan" }, efficiency: { absent: "no_growth_plan" }, sales: { absent: "no_growth_plan" } }, campaigns: [camp({ id: "g1", name: "Solo", platformCampaignId: "g1", sales: { absent: "no_growth_plan" }, orders: { absent: "no_growth_plan" } })] };
    h.channels = { data: { data: none, preview: false }, isError: false, refetch: vi.fn() };
    await mount();
    const row = [...container.querySelectorAll("tbody tr")].find((r) => r.textContent?.includes("Solo"))!;
    expect(row.textContent).toContain("–");
    expect(row.textContent).not.toContain("₹0");
    expect(container.textContent).toContain("Results are counted once Growth is set up");
  });

  it("★a plan waiting for Start is a row (Waiting on you, ₹0, not started); the Total stays when the filters leave no row", async () => {
    h.drafts = [{ id: "p1", name: "Boost: How we source our cardamom", status: "draft", brief: { goal: "boost_post", text: "" }, apps: { linkedin: { on: true } } }];
    h.channels = { data: { data: DATA, preview: false }, isError: false, refetch: vi.fn() };
    await mount();
    const row = [...container.querySelectorAll("tbody tr")].find((r) => r.textContent?.includes("Boost: How we source"))!;
    const cellsText = [...row.querySelectorAll("td")].map((c) => c.textContent?.replace(/\s+/g, " ").trim());
    expect(cellsText[1]).toContain("LinkedIn");
    expect(cellsText.slice(2, 9)).toEqual(["More engagement", "Waiting on you", "₹0", "not started", "–. Not started yet: nothing has run.", "–. Not started yet: nothing has run.", "–. Not started yet: nothing has run."]);
    expect(row.querySelector('a[href="/dashboard/growth/campaigns/new/plan?draft=p1"]')).not.toBeNull();
    const search = container.querySelector('input[type="search"]') as HTMLInputElement;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(search, "zzzz-no-such");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("No campaigns match");
    expect(container.querySelector('[data-slot="breakdown-total"]')?.textContent).toContain("Whole business");
  });
});
