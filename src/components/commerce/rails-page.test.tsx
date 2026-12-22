// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { PlacementsData, RailRow, RailsData } from "@/lib/api/commerce-rails";
vi.mock("@/hooks/use-when-zone", () => ({ useWhenZone: () => "Asia/Kolkata" }));

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  list: {} as { data?: unknown; isPending: boolean; isError: boolean; error: unknown; refetch: () => void },
  placements: {} as { data?: unknown; isError: boolean },
  suggestions: { data: { suggestions: [] as unknown[] }, isPending: false, isError: false, refetch: () => {} } as { data?: { suggestions: unknown[] }; isPending: boolean; isError: boolean; refetch: () => void },
  publish: { mutate: vi.fn(), isPending: false },
  unpublish: { mutate: vi.fn(), isPending: false },
  end: { mutate: vi.fn(), isPending: false },
  add: { mutate: vi.fn(), isPending: false },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-rails", () => ({
  useRails: () => h.list,
  useRailPlacements: () => h.placements,
  useRailSuggestions: () => h.suggestions,
  usePublishRail: () => h.publish,
  useUnpublishRail: () => h.unpublish,
  useEndRailTest: () => h.end,
  useAddRailFromSuggestion: () => h.add,
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m1" }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => children, ConnectStore: () => null, isNoStore: () => false }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => children }));

const { RailsPage, READ_ONLY_NOTE } = await import("./rails-page");

const rail = (over: Partial<RailRow> = {}): RailRow => ({
  zoneId: "z1", title: "Best sellers home", railType: "bestsellers", context: "global",
  status: { kind: "live", label: "Live", tone: "success", published: true },
  rankingStrategy: "bestsellers", refresh: { mode: "auto", lastRefreshedAt: null, nextRefreshAt: null },
  productCount: 8, servingCount: 8, mirror: { state: "current", reason: null },
  performance: { days: 30, impressions: 1000, clicks: 70, ctr: 0.07, orders: 4, liftStatus: "insufficient", experiment: null }, ...over,
});
const data = (over: Partial<RailsData> = {}): RailsData => ({ supported: true, canDecide: true, currency: "INR", shopDomain: "s.myshopify.com", rails: [rail()], totals: { days: 30, clicks: 70, previousClicks: 70, orders: 4, sales: 1000, currency: "INR", truncated: false }, ...over });
const placed: PlacementsData = {
  checked: true, zones: [{ zoneId: "z1", placements: [{ template: "index", state: "rendering" }] }], unboundBlocks: [], unresolvedBlocks: [], productContextBlocks: [],
  editorLinks: { index: "https://e/index", product: "https://e/product", collection: "https://e/collection", cart: "https://e/cart" },
};

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<RailsPage />));
const btn = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.list = { data: data(), isPending: false, isError: false, error: null, refetch: vi.fn() };
  h.placements = { data: placed, isError: false };
  h.suggestions = { data: { suggestions: [] }, isPending: false, isError: false, refetch: () => {} };
  for (const m of [h.publish, h.unpublish, h.end, h.add]) m.mutate = vi.fn();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("Smart rails page", () => {
  it("shows each rail with where, how picked, clicks, orders and its status", async () => {
    await show();
    const row = container.querySelector("tbody tr")!;
    expect(row.textContent).toContain("Best sellers home");
    expect(row.textContent).toContain("Home page");
    expect(row.textContent).toContain("Best sellers · refreshed by itself");
    expect(row.textContent).toContain("70");
    expect(row.textContent).toContain("Live");
    expect(container.textContent).toContain("the storefront's own count");
  });

  it("an unreadable theme says could not check, never not on your theme", async () => {
    h.placements = { data: { checked: false }, isError: false };
    await show();
    expect(container.textContent).toContain("Could not check your theme");
    expect(container.textContent).not.toContain("Not on your store");
    expect(container.querySelector("[data-slot=theme-block-missing]")).toBeNull();
  });

  it("a published rail with no block shows the banner with the theme editor links", async () => {
    h.list = { ...h.list, data: data({ rails: [rail({ status: { kind: "not_placed", label: "Published, not on a page", tone: "warning", published: true } })] }) };
    await show();
    const banner = container.querySelector("[data-slot=theme-block-missing]")!;
    expect(banner).not.toBeNull();
    expect(banner.querySelector("a[href='https://e/cart']")).not.toBeNull();
  });

  it("members read only: no buttons that write, and a note says why", async () => {
    h.list = { ...h.list, data: data({ canDecide: false, rails: [rail({ status: { kind: "draft", label: "Draft", tone: "info", published: false } })] }) };
    h.suggestions = { ...h.suggestions, data: { suggestions: [{ railType: "trending", title: "Trending", why: "w", evidenceLine: "e" }] } };
    await show();
    expect(container.textContent).toContain(READ_ONLY_NOTE);
    expect(btn("Publish")).toBeUndefined();
    expect(btn("Add as draft · free")).toBeUndefined();
  });

  it("an owner adds a suggestion as a draft and publishes a draft only after the confirm", async () => {
    h.list = { ...h.list, data: data({ rails: [rail({ status: { kind: "draft", label: "Draft", tone: "info", published: false } })] }) };
    h.suggestions = { ...h.suggestions, data: { suggestions: [{ railType: "trending", title: "Trending", why: "w", evidenceLine: "e" }] } };
    await show();
    await act(async () => btn("Add as draft · free")!.click());
    expect(h.add.mutate).toHaveBeenCalledWith({ railType: "trending" }, expect.anything());
    await act(async () => btn("Publish")!.click());
    expect(h.publish.mutate).not.toHaveBeenCalled();
    const confirm = [...document.querySelectorAll("button")].find((b) => b.textContent === "Publish" && b.closest("[role=alertdialog],[role=dialog]"));
    await act(async () => confirm!.click());
    expect(h.publish.mutate).toHaveBeenCalledWith({ zoneId: "z1" }, expect.anything());
  });

  const runningTest = (over: Record<string, unknown> = {}) => ({
    variantStrategy: "trending", splitPct: 50, daysRunning: 9,
    arms: {
      a: { sessions: 100, impressions: 1000, clicks: 5, ctr: 0.1, addToCartRate: 0.05, orders: 1, conversion: null },
      b: { sessions: 100, impressions: 1000, clicks: 9, ctr: 0.1, addToCartRate: 0.053, orders: 2, conversion: null },
    },
    result: { verdict: "not_enough_data" as const, label: "Not enough data yet", note: "Needs more shoppers.", minSessionsPerArm: 100 }, ...over,
  });
  const withTest = (e: ReturnType<typeof runningTest>) => {
    h.list = { ...h.list, data: data({ rails: [rail({ performance: { days: 30, impressions: 1, clicks: 1, ctr: null, orders: 0, liftStatus: "off", experiment: e } })] }) };
  };

  it("a running test says the day, add to cart so far and that it is too early, and ending it asks which shelf to keep", async () => {
    withTest(runningTest());
    await show();
    const card = container.querySelector("[data-slot=rails-test]")!;
    expect(card.textContent).toContain("Test running");
    expect(card.textContent).toContain("day 9");
    expect(card.textContent).toContain("Add to cart is 6% higher on the new shelf so far; too early to call.");
    await act(async () => btn("End test")!.click());
    expect(h.end.mutate).not.toHaveBeenCalled();
    // the safe choice (nothing changes) is the default; choose the new shelf, then confirm
    // the choice is a control with its own label, not read as part of the dialog's description
    const dialog = document.querySelector("[role=alertdialog]")!;
    const described = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
    expect(described).not.toBeNull();
    expect(described!.querySelector("[role=radiogroup]")).toBeNull();
    expect(dialog.querySelector("[role=radiogroup][aria-label='Which shelf to keep']")).not.toBeNull();
    const keepNew = document.querySelector("[role=alertdialog] #keep-b-z1") as HTMLButtonElement;
    await act(async () => keepNew.click());
    const confirm = [...document.querySelectorAll("[role=alertdialog] button")].find((b) => b.textContent === "End test");
    await act(async () => (confirm as HTMLButtonElement).click());
    expect(h.end.mutate).toHaveBeenCalledWith({ zoneId: "z1", winner: "b" }, expect.anything());
  });

  it("ending a test without choosing keeps the current shelf", async () => {
    withTest(runningTest());
    await show();
    await act(async () => btn("End test")!.click());
    const confirm = [...document.querySelectorAll("[role=alertdialog] button")].find((b) => b.textContent === "End test");
    await act(async () => (confirm as HTMLButtonElement).click());
    expect(h.end.mutate).toHaveBeenCalledWith({ zoneId: "z1", winner: "a" }, expect.anything());
  });

  it("a member sees the test but no End test button", async () => {
    h.access = { known: true, canDecide: false, canAct: false };
    withTest(runningTest());
    await show();
    expect(container.querySelector("[data-slot=rails-test]")).not.toBeNull();
    expect(btn("End test")).toBeUndefined();
  });

  it("a failed theme read says could not check on every row, never an endless Checking", async () => {
    h.placements = { data: undefined, isError: true };
    await show();
    expect(container.textContent).toContain("Could not check your theme");
    expect(container.textContent).not.toContain("Checking your theme");
  });

  it("the empty list words depend on who is looking and whether there is a suggestion", async () => {
    h.list = { ...h.list, data: data({ rails: [] }) };
    await show();
    expect(container.textContent).toContain("Peakhour suggests rails once");
    h.suggestions = { ...h.suggestions, data: { suggestions: [{ railType: "t", title: "T", why: "w", evidenceLine: "e" }] } };
    await show();
    expect(container.textContent).toContain("Add one from the suggestions below");
    h.list = { ...h.list, data: data({ rails: [], canDecide: false }) };
    await show();
    expect(container.textContent).toContain("An owner or admin can add one");
  });

  it("an Add that finds the rail already live says so", async () => {
    h.suggestions = { ...h.suggestions, data: { suggestions: [{ railType: "trending", title: "Trending", why: "w", evidenceLine: "e" }] } };
    await show();
    await act(async () => btn("Add as draft · free")!.click());
    const { toast } = await import("sonner");
    (h.add.mutate.mock.calls[0]![1] as { onSuccess: (r: unknown) => void }).onSuccess({ reused: true, active: true });
    expect(toast.success).toHaveBeenCalledWith("This rail is already on your store.");
  });

  it("another channel and an empty store each get their own words", async () => {
    h.list = { ...h.list, data: data({ supported: false, rails: [] }) };
    await show();
    expect(container.textContent).toContain("Smart rails are for Shopify stores");
    h.list = { ...h.list, data: data({ rails: [] }) };
    await show();
    expect(container.textContent).toContain("No Smart rails yet");
  });

  it("the four tiles: rails live with their pages, clicks with the change, orders, and sales in the store's money", async () => {
    h.list = { ...h.list, data: data({ totals: { days: 30, clicks: 2140, previousClicks: 1910, orders: 86, sales: 61200, currency: "INR", truncated: false } }) };
    await show();
    const tiles = container.textContent!;
    expect(tiles).toContain("Rails live");
    expect(tiles).toContain("on home pages");
    expect(tiles).toContain("Clicks on rail products");
    expect(tiles).toContain("2,140");
    expect(tiles).toContain("12% vs the 30 days before");
    expect(tiles).toContain("last 30 days");
    expect(tiles).toContain("Orders with a rail product");
    expect(tiles).toContain("86");
    expect(tiles).toContain("Sales from rail products");
    expect(tiles).toContain("61,200.00");
    expect(tiles).toContain("counted in store sales");
  });

  it("an api that sends no totals yet is not a failed read: clicks add up, the store-wide figures wait, nothing says it failed", async () => {
    h.list = { ...h.list, data: data({ totals: undefined }) };
    await show();
    expect(container.querySelector("[data-slot=rails-totals-unread]")).toBeNull();
    expect(container.textContent).not.toContain("Could not be read just now");
    expect(container.textContent).toContain("Clicks on rail products");
    expect(container.textContent).toContain("70");
    expect(container.textContent).toContain("Not counted yet");
  });

  it("an api with no totals yet adds the rails up and says so, never 'Not counted yet' beside counts in the table", async () => {
    h.list = { ...h.list, data: data({ totals: undefined }) };
    await show();
    const text = container.textContent!;
    expect(text).toContain("added up from the rails below");
    expect(text).toContain("an order on two rails counts twice");
    // sales are not in the rows, so only that tile waits
    expect(text.match(/Not counted yet/g)).toHaveLength(1);
  });

  it("a totals read that failed is said, not shown as zero; the table still shows", async () => {
    h.list = { ...h.list, data: data({ totals: null }) };
    await show();
    expect(container.querySelector("[data-slot=rails-totals-unread]")).not.toBeNull();
    expect(container.textContent).toContain("Could not be read just now");
    expect(container.querySelector("tbody tr")!.textContent).toContain("Best sellers home");
  });

  it("sales the api could not total say why, never 0", async () => {
    h.list = { ...h.list, data: data({ totals: { days: 30, clicks: 5, previousClicks: 0, orders: 2, sales: null, currency: null, truncated: false } }) };
    await show();
    expect(container.textContent).toContain("some orders have no price or mix currencies");
    expect(container.textContent).not.toContain("0.00");
    // no earlier window to compare: no change is shown
    expect(container.textContent).not.toContain("vs the 30 days before");
  });

  it("the table says how products are picked, with clicks and orders per rail", async () => {
    await show();
    expect(container.querySelector("thead")!.textContent).toContain("How products are picked");
    expect(container.querySelector("tbody tr")!.textContent).toContain("70");
  });
});
