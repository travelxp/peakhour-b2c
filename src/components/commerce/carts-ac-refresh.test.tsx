// @vitest-environment jsdom
/**
 * Review 2026-12-26, with real react-query (only the api and the providers are replaced):
 *  - a cart button switch that WAS saved stays where the merchant put it when the refetch after the save fails;
 *  - "Check again" on Set up says "Checking…" for its own press only, never for a background read (the 5 s poll after a test send).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { WaOverview } from "@/lib/wa-marketing";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ dryReads: 0, fail: false, patchFails: false, hold: null as null | Promise<void> }));
const overview = () => ({
  supported: true,
  stopped: false,
  settings: { cartRecovery: { enabled: true, delayMinutes: 60, secondReminder: true }, broadcasts: { enabled: false }, frequencyCap: { max: 1, perDays: 3 } },
  recovery: { ready: "ready", counts: { watching: 0, reminded: 0, recovered: 0 }, recoveredRevenue: [], windowDays: 30, cartButton: { enabled: true, whatsappReady: true, embedSeen: null, counts: null } },
  ratesAsOf: "2026-12-23",
  currency: "INR",
});
vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(async (path: string) => {
      if (path.includes("/carts/dry-run")) {
        h.dryReads++;
        return { checkouts: [] };
      }
      if (h.hold) await h.hold;
      if (h.fail) throw new Error("network down");
      return overview();
    }),
    patch: vi.fn(async () => {
      if (h.patchFails) throw new Error("refused");
      return { settings: {} };
    }),
    post: vi.fn(),
  },
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: "o" }, orgs: [{ _id: "o", role: "owner" }], business: { _id: "b" }, user: null }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { merchantId: "m", name: "Acme", currency: "INR" }, merchantId: undefined, path: (p: string) => p }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: String, formatDate: (d: string) => d, formatDateTime: String, formatRelativeTime: () => "now" }) }));
vi.mock("@/components/commerce/carts-list", () => ({ CartsList: () => null, CartMessagePreview: () => null }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { CartsButtonPage } = await import("./carts-button");
const { CartsSetupPage } = await import("./carts-setup");
const { keepSavedButton } = await import("@/hooks/use-wa-marketing");

let host: HTMLDivElement;
let root: Root;
let client: QueryClient;
const tick = async () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const show = async (page: React.ReactNode) => {
  await act(async () => { root.render(<QueryClientProvider client={client}>{page}</QueryClientProvider>); });
  await tick();
};
beforeEach(() => {
  Object.assign(h, { dryReads: 0, fail: false, patchFails: false, hold: null });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  client.clear();
});

describe("the cart button switch after a save", () => {
  const sw = () => host.querySelector("#cb-enabled") as HTMLElement;
  const press = async () => {
    await act(async () => { sw().click(); });
    await tick();
  };
  it("saved, but the refetch failed: the switch stays off under the stale banner", async () => {
    await show(<CartsButtonPage />);
    expect(sw().getAttribute("aria-checked")).toBe("true");
    h.fail = true;
    await press();
    expect(host.querySelector("[data-stale-banner]")).not.toBeNull();
    expect(sw().getAttribute("aria-checked")).toBe("false");
  });
  it("a save that was refused leaves the switch where it was, and says so", async () => {
    await show(<CartsButtonPage />);
    h.patchFails = true;
    await press();
    expect(sw().getAttribute("aria-checked")).toBe("true");
    expect(host.textContent).toContain("Nothing was changed.");
  });
  it("only the store that was saved is marked, and a status with no cart button is left alone", () => {
    const at = (k: string) => ["wa-marketing", "overview", k];
    client.setQueryData(at("a"), overview());
    client.setQueryData(at("b"), overview());
    client.setQueryData(at("c"), { supported: false });
    keepSavedButton(client, ["a"], false);
    keepSavedButton(client, ["c"], false);
    keepSavedButton(client, ["none"], false);
    expect(client.getQueryData<WaOverview>(at("a"))?.recovery.cartButton?.enabled).toBe(false);
    expect(client.getQueryData<WaOverview>(at("b"))?.recovery.cartButton?.enabled).toBe(true);
    expect(client.getQueryData(at("c"))).toEqual({ supported: false });
    expect(client.getQueryData(at("none"))).toBeUndefined();
  });
});

describe("Check again on Set up", () => {
  const button = () => [...host.querySelectorAll("button")].find((b) => /Check again|Checking…/.test(b.textContent ?? ""))!;
  const held = () => {
    let release = () => undefined as void;
    h.hold = new Promise<void>((r) => (release = () => r()));
    return () => { h.hold = null; release(); };
  };
  it("a background read leaves it alone; its own press says Checking… until the read is back", async () => {
    await show(<CartsSetupPage />);
    let release = held();
    await act(async () => { void client.refetchQueries({ queryKey: ["wa-marketing", "overview"] }); });
    await tick();
    expect(client.isFetching({ queryKey: ["wa-marketing", "overview"] })).toBe(1);
    expect(button().textContent).toBe("Check again");
    expect((button() as HTMLButtonElement).disabled).toBe(false);
    release();
    await tick();
    release = held();
    await act(async () => { button().click(); });
    expect(button().textContent).toBe("Checking…");
    expect((button() as HTMLButtonElement).disabled).toBe(true);
    release();
    await tick();
    expect(button().textContent).toBe("Check again");
  });
  it("its press reads the dry run on screen again too; a background read does not", async () => {
    await show(<CartsSetupPage />);
    const before = h.dryReads;
    expect(before).toBeGreaterThan(0); // the card is on screen
    await act(async () => { void client.refetchQueries({ queryKey: ["wa-marketing", "overview"] }); });
    await tick();
    expect(h.dryReads).toBe(before);
    await act(async () => { button().click(); });
    await tick();
    expect(h.dryReads).toBe(before + 1);
  });
  it("a press whose read FAILS lets go of the button", async () => {
    await show(<CartsSetupPage />);
    h.fail = true;
    await act(async () => { button().click(); });
    await tick();
    expect(button().textContent).toBe("Check again");
    expect(host.querySelector("[data-stale-banner]")).not.toBeNull();
  });
});
