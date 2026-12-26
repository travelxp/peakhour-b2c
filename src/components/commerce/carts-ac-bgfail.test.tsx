// @vitest-environment jsdom
/**
 * Round 5 (2026-12-24): a FAILED BACKGROUND READ must not turn the page into an error. A copy of the window test's harness; here the status read fails after the page is up.
 * (original note) ★ A WINDOW CHANGE MUST NOT WIPE UNSAVED SETTINGS (review round 2). The page's window used to be part of the status read's key, so a new window put that read back to "pending", the page showed its loading state,
 * and the settings form unmounted with the merchant's typed edits. Real react-query runs here; only the api, the window and the heavy children are replaced.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const win = vi.hoisted(() => ({ days: 30 }));
const calls = vi.hoisted(() => ({ paths: [] as string[], release: null as null | (() => void), fail: false }));

const overview = (windowDays?: number) => ({
  supported: true,
  stopped: false,
  settings: { cartRecovery: { enabled: true, delayMinutes: 60, secondReminder: true, sendWindow: { startHour: 9, endHour: 21 } }, broadcasts: { enabled: false }, frequencyCap: { max: 1, perDays: 3 } },
  recovery: { ready: "ready", counts: { watching: 0, reminded: 0, recovered: 0 }, recoveredRevenue: [], windowDays: 30, funnel: { windowDays: windowDays ?? 30, abandoned: 10, reminded: 4, orderedAfterReminder: 1, orderedWithoutReminder: 0, excluded: {}, valueLeft: [] } },
  ratesAsOf: "2026-12-23",
  currency: "INR",
});

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(async (path: string) => {
      calls.paths.push(path);
      if (calls.fail && path.endsWith("/overview")) throw new Error("network down");
      if (path.includes("/carts/dry-run")) return { checkouts: [] };
      if (path.includes("/carts/options")) return { offers: [], zone: "Asia/Kolkata", selected: null };
      const m = /overview\?days=(\d+)/.exec(path);
      if (m && Number(m[1]) !== 30) await new Promise<void>((r) => (calls.release = r)); // the second window answers slowly: the page must not blank while it loads
      return overview(m ? Number(m[1]) : undefined);
    }),
    patch: vi.fn(),
    post: vi.fn(),
  },
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: "o" }, orgs: [{ _id: "o", role: "owner" }], business: { _id: "b" }, user: null }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { merchantId: "m", name: "Acme", currency: "INR" }, merchantId: undefined, path: (p: string) => p }) }));
vi.mock("@/components/console/window-picker", () => ({ useWindow: () => ({ compare: true, window: "custom", days: win.days, from: "2026-11-07", to: "2026-12-04", compareLabel: "vs prior" }) }));
vi.mock("@/hooks/use-commerce-console", () => ({ useCartsDetail: () => ({ isPending: true, isError: false, data: undefined }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatDate: (d: string) => d, formatDateTime: (d: string) => d, formatRelativeTime: () => "now" }) }));
vi.mock("@/components/commerce/carts-list", () => ({ CartsList: () => null, CartMessagePreview: () => null }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { CartsPage } = await import("./win-back");
const { CartsSetupPage } = await import("./carts-setup");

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


describe("a failed background read of the status", () => {
  it("keeps the settings form and what was typed (the error shows only when there is no data)", async () => {
    await act(async () => root.render(view()));
    await tick();
    const max = () => host.querySelector<HTMLInputElement>("#wb-max")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(max(), "7");
      max().dispatchEvent(new Event("input", { bubbles: true }));
    });
    calls.fail = true;
    await act(async () => { await client.invalidateQueries({ queryKey: ["wa-marketing", "overview"] }); });
    await tick();
    expect(client.getQueryState(["wa-marketing", "overview", "o", "b", null])?.status).toBe("error");
    expect(host.querySelector("#wb-max")).not.toBeNull();
    expect(max().value).toBe("7");
    // ★ round 6: the page says so, and offers a retry, instead of looking current
    expect(host.textContent).toContain("Couldn't refresh. Showing the last answer.");
    expect(host.textContent).toContain("Try again");
    expect(host.querySelector("[data-stale-banner]")).not.toBeNull();
    calls.fail = false;
  });
  it("the Set up page keeps its steps and says it could not refresh, with Try again", async () => {
    await act(async () => root.render(<QueryClientProvider client={client}><CartsSetupPage /></QueryClientProvider>));
    await tick();
    expect(host.querySelector("[data-setup]")).not.toBeNull();
    calls.fail = true;
    await act(async () => { await client.invalidateQueries({ queryKey: ["wa-marketing", "overview"] }); });
    await tick();
    expect(host.querySelector("[data-setup]")).not.toBeNull();
    expect(host.querySelector("[data-stale-banner]")?.textContent).toContain("Couldn't refresh. Showing the last answer.");
    calls.fail = false;
  });
});
