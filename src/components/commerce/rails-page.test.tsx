// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { PlacementsData, RailRow, RailsData } from "@/lib/api/commerce-rails";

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
const data = (over: Partial<RailsData> = {}): RailsData => ({ supported: true, canDecide: true, currency: "INR", shopDomain: "s.myshopify.com", rails: [rail()], ...over });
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
    expect(container.textContent).toContain("the storefront's own count, not verified");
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
    expect(btn("Add as draft")).toBeUndefined();
  });

  it("an owner adds a suggestion as a draft and publishes a draft only after the confirm", async () => {
    h.list = { ...h.list, data: data({ rails: [rail({ status: { kind: "draft", label: "Draft", tone: "info", published: false } })] }) };
    h.suggestions = { ...h.suggestions, data: { suggestions: [{ railType: "trending", title: "Trending", why: "w", evidenceLine: "e" }] } };
    await show();
    await act(async () => btn("Add as draft")!.click());
    expect(h.add.mutate).toHaveBeenCalledWith({ railType: "trending" }, expect.anything());
    await act(async () => btn("Publish")!.click());
    expect(h.publish.mutate).not.toHaveBeenCalled();
    const confirm = [...document.querySelectorAll("button")].find((b) => b.textContent === "Publish" && b.closest("[role=alertdialog],[role=dialog]"));
    await act(async () => confirm!.click());
    expect(h.publish.mutate).toHaveBeenCalledWith({ zoneId: "z1" }, expect.anything());
  });

  it("a running test shows both shelves and ending it names the winner", async () => {
    const experiment = { variantStrategy: "trending", splitPct: 50, daysRunning: 4, arms: { a: { sessions: 100, impressions: 1, clicks: 5, ctr: 0.1, orders: 1, conversion: null }, b: { sessions: 100, impressions: 1, clicks: 9, ctr: 0.1, orders: 2, conversion: null } }, result: { verdict: "not_enough_data" as const, label: "Not enough data yet", note: "Needs more shoppers." } };
    h.list = { ...h.list, data: data({ rails: [rail({ performance: { days: 30, impressions: 1, clicks: 1, ctr: null, orders: 0, liftStatus: "off", experiment } })] }) };
    await show();
    const card = container.querySelector("[data-slot=rails-test]")!;
    expect(card.textContent).toContain("Not enough data yet");
    expect(card.textContent).toContain("Current shelf (A)");
    await act(async () => btn("Keep the new shelf")!.click());
    const confirm = [...document.querySelectorAll("button")].find((b) => b.textContent === "End test");
    await act(async () => confirm!.click());
    expect(h.end.mutate).toHaveBeenCalledWith({ zoneId: "z1", winner: "b" }, expect.anything());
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
    await act(async () => btn("Add as draft")!.click());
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
});
