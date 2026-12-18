// @vitest-environment jsdom
/** Reading the posts made on X directly (lane NP): off by default, the price is the api's, ON asks first (Yes / No), OFF does not, no price means it cannot be turned on. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { XOutsidePostsStatus } from "@/lib/x-posting";

const h = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz1" } }) }));
vi.mock("@/lib/api", () => ({ api: { get: h.get, put: h.put }, API_BASE_URL: "https://api.example" }));

const { XOutsidePostsCard } = await import("./x-outside-posts-card");
const lib = await import("@/lib/x-posting");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const status = (over: Partial<XOutsidePostsStatus> = {}): XOutsidePostsStatus => ({ connected: true, enabled: false, peaksPerUnit: 60, postsPerUnit: 10, ...over });

let root: Root;
let host: HTMLElement;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  h.get.mockReset();
  h.put.mockReset();
});
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function settle(n = 4) { for (let i = 0; i < n; i++) await flush(); }
async function mount(initial: XOutsidePostsStatus) {
  let current = initial;
  h.get.mockImplementation(async () => current);
  h.put.mockImplementation(async (_u: string, b: { enabled: boolean }) => { current = { ...current, enabled: b.enabled }; return current; });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<QueryClientProvider client={client}><XOutsidePostsCard /></QueryClientProvider>); });
  await settle();
}
const sw = () => host.querySelector<HTMLButtonElement>("#x-outside-posts")!;
const dialog = () => document.body.querySelector<HTMLElement>('[data-testid="x-outside-confirm"]');
const button = (label: string) => [...document.body.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === label);
const click = async (el: HTMLElement | undefined) => { await act(async () => { el!.click(); }); await settle(); };

describe("the X outside-posts card", () => {
  it("starts off and shows the api's price", async () => {
    await mount(status());
    expect(sw().getAttribute("aria-checked")).toBe("false");
    expect(host.querySelector('[data-testid="x-outside-price"]')!.textContent).toBe("60 Peaks for every 10 posts X returns.");
  });
  it("turning it ON asks first with the price; nothing is saved until Yes", async () => {
    await mount(status());
    await click(sw());
    expect(dialog()!.textContent).toContain("60 Peaks");
    expect(h.put).not.toHaveBeenCalled();
    await click(button("Yes"));
    expect(h.put).toHaveBeenCalledWith("/v1/x/content/posting/outside-posts", { enabled: true });
    expect(sw().getAttribute("aria-checked")).toBe("true");
  });
  it("No saves nothing", async () => {
    await mount(status());
    await click(sw());
    await click(button("No"));
    expect(dialog()).toBeNull();
    expect(h.put).not.toHaveBeenCalled();
  });
  it("turning it OFF asks nothing", async () => {
    await mount(status({ enabled: true }));
    await click(sw());
    expect(dialog()).toBeNull();
    expect(h.put).toHaveBeenCalledWith("/v1/x/content/posting/outside-posts", { enabled: false });
  });
  it("with no price it cannot be turned on", async () => {
    await mount(status({ peaksPerUnit: null }));
    expect(sw().disabled).toBe(true);
    expect(host.textContent).toContain("not set yet");
  });
  it("a failed save is shown as an error", async () => {
    await mount(status());
    h.put.mockRejectedValueOnce(new Error("Only an admin can change this."));
    await click(sw());
    await click(button("Yes"));
    expect(host.querySelector('[data-testid="x-outside-error"]')!.textContent).toBe("Only an admin can change this.");
  });
  it("a failed load says so", async () => {
    h.get.mockRejectedValue(new Error("boom"));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root.render(<QueryClientProvider client={client}><XOutsidePostsCard /></QueryClientProvider>); });
    await settle();
    expect(host.querySelector('[data-testid="x-outside-load-error"]')).not.toBeNull();
  });
  it("a read that is on keeps its Off control even when X is not connected any more", async () => {
    await mount(status({ connected: false, enabled: true }));
    expect(sw()).not.toBeNull();
    expect(sw().getAttribute("aria-checked")).toBe("true");
    await click(sw());
    expect(h.put).toHaveBeenCalledWith("/v1/x/content/posting/outside-posts", { enabled: false });
  });
  it("the answer to the save is shown at once, before the read-back; a read-back that fails is said", async () => {
    await mount(status({ enabled: true }));
    h.get.mockRejectedValue(new Error("down"));
    h.put.mockResolvedValue(status({ enabled: false }));
    await click(sw());
    expect(sw().getAttribute("aria-checked")).toBe("false");
    expect(host.querySelector('[data-testid="x-outside-error"]')!.textContent).toContain("could not be read back");
  });
  it("with no price there is no Yes to press: the dialog can only be closed", async () => {
    // an enabled read with no price can still be turned off, but nothing can be agreed to without a price
    await mount(status({ peaksPerUnit: null, enabled: false }));
    expect(sw().disabled).toBe(true);
    expect(button("Yes")).toBeUndefined();
  });
  it("for one post it says each post", () => {
    expect(lib.outsideRateLine({ peaksPerUnit: 5, postsPerUnit: 1 })).toBe("5 Peaks for each post X returns.");
    expect(lib.outsideRateLine({ peaksPerUnit: 60, postsPerUnit: 10 })).toBe("60 Peaks for every 10 posts X returns.");
  });
  it("helpers: no price gives no rate line", () => {
    expect(lib.outsideRateLine({ peaksPerUnit: null, postsPerUnit: 10 })).toBeNull();
  });
});
