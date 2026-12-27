// @vitest-environment jsdom
/**
 * ★ A WINDOW CHANGE MUST NOT WIPE UNSAVED SETTINGS (review round 2). The page's window used to be part of the status read's key, so a new window put that read back to "pending", the page showed its loading state,
 * and the settings form unmounted with the merchant's typed edits. Real react-query runs here; only the api, the window and the heavy children are replaced.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const win = vi.hoisted(() => ({ days: 30 }));
const calls = vi.hoisted(() => ({ paths: [] as string[], release: null as null | (() => void), noList: false, unsupported: false }));

const overview = (windowDays?: number) => ({
  supported: true,
  stopped: false,
  settings: { cartRecovery: { enabled: true, delayMinutes: 60, secondReminder: true, sendWindow: { startHour: 9, endHour: 21 } }, broadcasts: { enabled: false }, frequencyCap: { max: 1, perDays: 3 } },
  recovery: { ready: "ready", counts: { watching: 0, reminded: 0, recovered: 0 }, recoveredRevenue: [], windowDays: 30, funnel: { windowDays: windowDays ?? 30, abandoned: 10, reminded: 4, orderedAfterReminder: 1, orderedWithoutReminder: 0, excluded: {}, valueLeft: [] } },
  ratesAsOf: "2026-12-23",
  currency: "INR",
});

vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<object>()),
  api: {
    get: vi.fn(async (path: string) => {
      calls.paths.push(path);
      if (path.includes("/commerce/carts/list")) {
        // an api from before the route answers Hono's own 404
        if (calls.noList) {
          const { ApiError } = await import("@/lib/api");
          throw new ApiError("NOT_FOUND", "Route not found", 404);
        }
        return { channel: "shopify", support: "listed", contact: "full", zone: "Asia/Kolkata", rows: [], nextCursor: null, counts: null };
      }
      if (path.includes("/carts/options")) return { offers: [], zone: "Asia/Kolkata", selected: null };
      const m = /overview\?days=(\d+)/.exec(path);
      if (m && Number(m[1]) !== 30) await new Promise<void>((r) => (calls.release = r)); // the second window answers slowly: the page must not blank while it loads
      return { ...overview(m ? Number(m[1]) : undefined), ...(calls.unsupported ? { supported: false } : {}) };
    }),
    patch: vi.fn(),
    post: vi.fn(),
  },
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: "o" }, orgs: [{ _id: "o", role: "owner" }], business: { _id: "b" }, user: null }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { merchantId: "m", name: "Acme", currency: "INR" }, merchantId: undefined, path: (p: string) => p }) }));
vi.mock("@/components/console/window-picker", () => ({ useWindow: () => ({ compare: true, window: "custom", days: win.days, from: "2026-11-07", to: "2026-12-04", compareLabel: "vs prior" }) }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZoneState: () => ({ zone: "Asia/Kolkata", ready: true, failed: false, unset: false, retry: () => {} }) }));
vi.mock("@/providers/business-zone-provider", () => ({ useBusinessZoneState: () => ({ zone: "Asia/Kolkata", status: "ready", unset: false, retry: () => {} }), PickZonePrompt: () => null }));
vi.mock("@/hooks/use-commerce-console", () => ({ useCartsDetail: () => ({ isPending: true, isError: false, data: undefined }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatDate: (d: string) => d, formatDateTime: (d: string) => d, formatRelativeTime: () => "now" }) }));
vi.mock("@/components/commerce/carts-list", () => ({ CartsList: () => null, CartMessagePreview: () => null }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { CartsPage } = await import("./win-back");

let host: HTMLDivElement;
let root: Root;
let client: QueryClient;
const tick = async () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const view = () => (
  <QueryClientProvider client={client}>
    <CartsPage />
  </QueryClientProvider>
);

beforeEach(() => {
  win.days = 30;
  calls.noList = false;
  calls.unsupported = false;
  calls.paths = [];
  calls.release = null;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("changing the window with unsaved settings", () => {
  it("keeps what was typed, and the status read is never asked again with the window in its key", async () => {
    await act(async () => root.render(view()));
    await tick();
    const max = () => host.querySelector<HTMLInputElement>("#wb-max")!;
    expect(max()).not.toBeNull();
    // type an unsaved edit
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(max(), "7");
      max().dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(max().value).toBe("7");
    // the page's window changes: the funnel is asked for 7 days and is slow to answer
    win.days = 7;
    await act(async () => root.render(view()));
    await tick();
    expect(calls.paths.some((p) => p.includes("overview?days=7"))).toBe(true);
    // ★ the form is still on screen with the edit, while the new window loads
    expect(host.querySelector("#wb-max")).not.toBeNull();
    expect(max().value).toBe("7");
    await act(async () => calls.release?.());
    await tick();
    expect(max().value).toBe("7");
  });
});

describe("the list of every checkout takes the old Carts card's place", () => {
  const headings = () => [...host.querySelectorAll("h2")].map((x) => x.textContent);
  const settle = async () => { await tick(); await tick(); await tick(); };
  it("shows the new card, above the funnel, and no old one", async () => {
    await act(async () => root.render(view()));
    await settle();
    expect(headings()).toContain("Abandoned carts");
    expect(headings()).not.toContain("Carts");
    expect(headings().indexOf("Abandoned carts")).toBeLessThan(headings().findIndex((h) => h?.startsWith("Where your")));
  });
  it("an api without the route keeps today's page: the old card, never an empty list", async () => {
    calls.noList = true;
    await act(async () => root.render(view()));
    await settle();
    expect(headings()).toContain("Carts");
    expect(headings()).not.toContain("Abandoned carts");
  });
});

describe("an active store that takes no reminders (WooCommerce)", () => {
  const settle = async () => { await tick(); await tick(); await tick(); };
  beforeEach(() => {
    calls.unsupported = true;
  });
  it("still reaches the list of the business's Shopify store", async () => {
    await act(async () => root.render(view()));
    await settle();
    expect([...host.querySelectorAll("h2")].map((x) => x.textContent)).toContain("Abandoned carts");
    expect(host.textContent).toContain("Switch to your Shopify store");
  });
  it("on an api without the route keeps the old line", async () => {
    calls.noList = true;
    await act(async () => root.render(view()));
    await settle();
    expect(host.querySelectorAll("h2")).toHaveLength(0);
    expect(host.textContent).toContain("Connect a Shopify store to use them.");
  });
});
