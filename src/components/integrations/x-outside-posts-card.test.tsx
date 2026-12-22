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

const { XOutsidePostsCard, XOutsidePostsCardView } = await import("./x-outside-posts-card");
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
  h.put.mockImplementation(async (_u: string, b: { enabled?: boolean; views?: boolean }) => {
    current = b.views !== undefined ? { ...current, views: b.views } : { ...current, enabled: b.enabled as boolean, ...(b.enabled ? {} : { views: false }) };
    return current;
  });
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

describe("round 23: a stale X login is told to reconnect, not shown a switch that would be refused", () => {
  it("needsReconnect shows the Reconnect X link and no switch; a stale login that is ON still shows the switch so it can be turned off", async () => {
    await mount(status({ connected: false, needsReconnect: true }));
    expect(host.querySelector('[data-testid="x-outside-reconnect"]')!.textContent).toContain("Reconnect X");
    expect(host.querySelector('[data-testid="x-outside-reconnect"] a')!.getAttribute("href")).toBe("/dashboard/integrations");
    expect(sw()).toBeNull();
    expect(host.textContent).not.toContain("Connect your X account first.");
    act(() => root.unmount());
    host.remove();
    await mount(status({ connected: false, needsReconnect: true, enabled: true }));
    expect(host.querySelector('[data-testid="x-outside-reconnect"]')).not.toBeNull();
    expect(sw().getAttribute("aria-checked")).toBe("true");
  });
  it("an active login shows no reconnect link", async () => {
    await mount(status());
    expect(host.querySelector('[data-testid="x-outside-reconnect"]')).toBeNull();
    expect(sw()).not.toBeNull();
  });
});

const viewsSw = () => host.querySelector<HTMLButtonElement>("#x-views");

describe("XF: the views-and-likes choice under the read switch", () => {
  it("is not shown while the read is off, and is off by default once it is on", async () => {
    await mount(status());
    expect(viewsSw()).toBeNull();
    expect(host.querySelector('[data-testid="x-views-choice"]')).toBeNull();
    act(() => root.unmount());
    host.remove();
    await mount(status({ enabled: true }));
    expect(viewsSw()!.getAttribute("aria-checked")).toBe("false");
  });
  it("says the price from the api's row in its label, never typed", async () => {
    await mount(status({ enabled: true, peaksPerUnit: 60, postsPerUnit: 10 }));
    expect(host.querySelector('[data-testid="x-views-label"]')!.textContent).toBe("Also read views and likes 2 days after each post (+60 Peaks per 10 posts)");
    act(() => root.unmount());
    host.remove();
    await mount(status({ enabled: true, peaksPerUnit: 30, postsPerUnit: 5 }));
    expect(host.querySelector('[data-testid="x-views-label"]')!.textContent).toBe("Also read views and likes 2 days after each post (+30 Peaks per 5 posts)");
  });
  it("turning it ON asks first with the price; nothing is saved until Yes; the read stays on", async () => {
    await mount(status({ enabled: true }));
    await click(viewsSw()!);
    expect(document.body.querySelector('[data-testid="x-views-confirm"]')!.textContent).toContain("60 Peaks");
    expect(h.put).not.toHaveBeenCalled();
    await click(button("Yes"));
    expect(h.put).toHaveBeenCalledWith("/v1/x/content/posting/outside-posts", { views: true });
    expect(viewsSw()!.getAttribute("aria-checked")).toBe("true");
    expect(sw().getAttribute("aria-checked")).toBe("true");
  });
  it("No saves nothing; turning it OFF asks nothing", async () => {
    await mount(status({ enabled: true }));
    await click(viewsSw()!);
    await click(button("No"));
    expect(h.put).not.toHaveBeenCalled();
    act(() => root.unmount());
    host.remove();
    await mount(status({ enabled: true, views: true }));
    await click(viewsSw()!);
    expect(document.body.querySelector('[data-testid="x-views-confirm"]')).toBeNull();
    expect(h.put).toHaveBeenCalledWith("/v1/x/content/posting/outside-posts", { views: false });
  });
  it("turning the read OFF takes the choice with it", async () => {
    await mount(status({ enabled: true, views: true }));
    await click(sw());
    expect(h.put).toHaveBeenCalledWith("/v1/x/content/posting/outside-posts", { enabled: false });
    expect(viewsSw()).toBeNull();
  });
  it("with no price it cannot be turned on", async () => {
    await mount(status({ enabled: true, peaksPerUnit: null }));
    expect(viewsSw()!.disabled).toBe(true);
  });
  it("a refused save is shown as an error", async () => {
    await mount(status({ enabled: true }));
    h.put.mockRejectedValueOnce(new Error("Only an admin can change this."));
    await click(viewsSw()!);
    await click(button("Yes"));
    expect(host.querySelector('[data-testid="x-outside-error"]')!.textContent).toBe("Only an admin can change this.");
  });
});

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
    expect(host.querySelector('[data-testid="x-outside-error"]')!.textContent).toContain("could not check it again");
  });
  it("with no price there is no Yes to press: the dialog can only be closed", async () => {
    // an enabled read with no price can still be turned off, but nothing can be agreed to without a price
    await mount(status({ peaksPerUnit: null, enabled: false }));
    expect(sw().disabled).toBe(true);
    expect(button("Yes")).toBeUndefined();
  });
  it("★the dialog opened with no price has no Yes at all (the view is asked to confirm with peaksPerUnit null)", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const noop = () => undefined;
    await act(async () => { root.render(<XOutsidePostsCardView status={status({ peaksPerUnit: null })} busy={false} error={null} confirming onToggle={noop} onYes={noop} onNo={noop} />); });
    await settle();
    expect(dialog()).not.toBeNull();
    expect(dialog()!.textContent).toContain("not set yet");
    expect(button("Yes")).toBeUndefined();
    expect(button("No")).toBeDefined();
  });
  it("★a save whose answer has no usable status shows the switch as asked, and a failed read-back does not contradict it", async () => {
    await mount(status());
    h.put.mockResolvedValue(undefined);
    h.get.mockRejectedValue(new Error("down"));
    await click(sw());
    await click(button("Yes"));
    expect(sw().getAttribute("aria-checked")).toBe("true");
    const msg = host.querySelector('[data-testid="x-outside-error"]')!.textContent!;
    expect(msg).toMatch(/^Saved\./);
    expect(msg).not.toMatch(/not saved|failed|could not be saved/i);
  });
  it("★the confirmation counts with the api's postsPerUnit, never a typed number", () => {
    expect(lib.outsideConfirmSentence({ peaksPerUnit: 60, postsPerUnit: 25 })).toContain("until 25 are reached");
    expect(lib.outsideConfirmSentence({ peaksPerUnit: 60, postsPerUnit: 25 })).not.toMatch(/\bten\b/i);
    expect(lib.outsideConfirmSentence({ peaksPerUnit: 5, postsPerUnit: 1 })).not.toContain("until");
    expect(lib.X_OUTSIDE_COPY.switchHelp).toBe("Peakhour reads the posts you make on X, once a day, and lists them here. It reads only new posts, and you pay in Peaks for every post X returns (the price is shown above). X doesn't share views for these posts.");
  });
  it("for one post it says each post", () => {
    expect(lib.outsideRateLine({ peaksPerUnit: 5, postsPerUnit: 1 })).toBe("5 Peaks for each post X returns.");
    expect(lib.outsideRateLine({ peaksPerUnit: 60, postsPerUnit: 10 })).toBe("60 Peaks for every 10 posts X returns.");
  });
  it("helpers: no price gives no rate line", () => {
    expect(lib.outsideRateLine({ peaksPerUnit: null, postsPerUnit: 10 })).toBeNull();
  });
});
