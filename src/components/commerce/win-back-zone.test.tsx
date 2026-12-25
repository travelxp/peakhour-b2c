// @vitest-environment jsdom
/**
 * Abandoned carts, review round 2: the list-only view says "connect a store" only when there is none to connect, and the page's days are the business's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ list: {} as Record<string, unknown>, zones: [] as unknown[], picker: null as null | Record<string, unknown>, today: "2026-12-24", zone: {} as Record<string, unknown> }));
// the dashboard provider's resolved zone, the one the Orders page reads
vi.mock("@/providers/business-zone-provider", () => ({ useBusinessZoneState: () => h.zone, PickZonePrompt: () => <p>PICK A ZONE</p> }));
vi.mock("@/components/console/page-states", () => ({ LoadingState: ({ label }: { label: string }) => <p>{label}</p>, ErrorState: ({ what, onRetry }: { what: string; onRetry?: () => void }) => <button type="button" onClick={onRetry}>could not read {what}</button> }));
vi.mock("@/components/console/window-picker", () => ({
  useBusinessDay: () => h.today,
  useWindow: (zone: unknown) => (h.zones.push(zone), { from: "2026-11-25", to: "2026-12-24", days: 30, window: "30d", compare: false }),
  WindowPicker: (props: Record<string, unknown>) => ((h.picker = props), null),
}));
vi.mock("@/hooks/use-wa-marketing", () => ({ useWaOverview: () => ({ isPending: false, isError: false, data: { supported: false } }), useCartOptions: vi.fn(), useSaveWaSettings: vi.fn(), useWaFunnel: vi.fn() }));
vi.mock("@/hooks/use-carts-all", () => ({ useAllCarts: () => h.list }));
vi.mock("@/hooks/use-commerce-console", () => ({ useCartsDetail: vi.fn() }));
vi.mock("@/components/commerce/carts-all", () => ({ AllCartsCard: () => <p>CARD</p> }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

const { CartsPage, CartsWindowPicker } = await import("./win-back");

let host: HTMLDivElement;
let root: Root;
const show = (node: React.ReactNode) => act(async () => root.render(node));
beforeEach(() => {
  h.zones.length = 0;
  h.picker = null;
  h.today = "2026-12-24";
  h.zone = { zone: "Asia/Kolkata", status: "ready", unset: false, retry: () => {} };
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => act(() => root.unmount()));

describe("the list-only view", () => {
  const answer = (support: string) => ({ data: { pages: [{ support }] }, isError: false });
  it.each([
    ["while loading", { data: undefined, isError: false }, ""],
    ["after a failed read", { data: undefined, isError: true, error: { status: 502, code: "STORE_UNREADABLE" } }, ""],
    ["a channel that is not listed", answer("not_recorded"), ""],
    ["no store", answer("no_store"), " Connect a Shopify store to use them."],
    ["an api without the list", { data: undefined, isError: true, error: { status: 404, code: "NOT_FOUND", message: "Route not found" } }, " Connect a Shopify store to use them."],
    ["a Shopify store", answer("listed"), " Switch to your Shopify store to set them up."],
  ])("%s", async (name, list, extra) => {
    h.list = list;
    await show(<CartsPage />);
    expect(host.textContent).toBe(`CARDCart reminders work with Shopify stores.${extra}`.replace(name === "an api without the list" ? "CARD" : "\u0000", ""));
  });
});

describe("the page's days", () => {
  it("are cut in the business's zone, in the list and in the picker", async () => {
    h.list = { data: undefined, isError: false };
    await show(
      <>
        <CartsWindowPicker />
        <CartsPage />
      </>,
    );
    expect(h.zones).toEqual(["Asia/Kolkata"]);
    expect(h.picker).toMatchObject({ timeZone: "Asia/Kolkata", noFuture: true, maxDays: 366 });
  });

  it("the picker's oldest day follows the business's live day, two days inside the api's 366", async () => {
    await show(<CartsWindowPicker />);
    expect(h.picker).toMatchObject({ minDate: "2025-12-25" });
    h.today = "2026-12-25";
    await show(<CartsWindowPicker />);
    expect(h.picker).toMatchObject({ minDate: "2025-12-26" });
    // the oldest day's midnight is never 366 days back, even late in the day after a clock change
    expect(Date.parse("2026-12-25T23:59:59Z") + 3_600_000 - Date.parse("2025-12-26T00:00:00Z")).toBeLessThan(366 * 86_400_000);
  });

  it.each([
    ["still being read", { zone: null, status: "pending", unset: false }, "Reading your business time zone"],
    ["unreadable", { zone: null, status: "error", unset: false }, "could not read your business time zone"],
    ["not set", { zone: null, status: "ready", unset: true }, "PICK A ZONE"],
  ])("a zone %s: words, no picker and no list", async (_name, state, words) => {
    const retry = vi.fn();
    h.zone = { ...state, retry };
    h.list = { data: undefined, isError: false };
    await show(
      <>
        <CartsWindowPicker />
        <CartsPage />
      </>,
    );
    expect(host.textContent).toContain(words);
    expect(host.textContent).not.toContain("CARD");
    expect(h.picker).toBeNull();
    if (state.status === "error") {
      await act(async () => host.querySelector("button")!.click());
      expect(retry).toHaveBeenCalled();
    }
  });
});
