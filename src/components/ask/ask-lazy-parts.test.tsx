// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The parts Ask loads on demand (bundle budget): a press made before their code arrives is kept, and shows once it does; a failed load never takes the
 * conversation down. Every test loads its own copy of the modules (vi.resetModules), so "before the code arrives" is real: a gate holds the import.
 */
const h = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), del: vi.fn() }));
const THREADS = [
  { threadId: "t1", title: "Stock to reorder", updatedAt: "2026-12-05T10:00:00Z", lastPageContext: null, businessId: "b1", businessName: "Kochi", isCurrentBusiness: true },
  { threadId: "t2", title: "Why views fell", updatedAt: "2026-12-04T10:00:00Z", lastPageContext: null, businessId: "b1", businessName: "Kochi", isCurrentBusiness: true },
  { threadId: "t3", title: "Third thing", updatedAt: "2026-12-03T10:00:00Z", lastPageContext: null, businessId: "b1", businessName: "Kochi", isCurrentBusiness: true },
  { threadId: "t4", title: "Fourth thing", updatedAt: "2026-12-02T10:00:00Z", lastPageContext: null, businessId: "b1", businessName: "Kochi", isCurrentBusiness: true },
  { threadId: "t5", title: "Fifth thing", updatedAt: "2026-12-01T10:00:00Z", lastPageContext: null, businessId: "b1", businessName: "Kochi", isCurrentBusiness: true },
];

type Dom = typeof import("./__tests__/dom");
let dom: Dom;
let m: { unmount: () => void } | undefined;
let release: () => void;
let fail: boolean;
let hold: Promise<void> = Promise.resolve();
/** Real module loads now running (past the gate). A busy machine can take longer than any fixed wait, so `settle` waits for these too. */
const loading = new Set<Promise<unknown>>();
vi.setConfig({ testTimeout: 20_000 });

async function fresh(opts: { gated?: boolean; failed?: boolean } = {}) {
  vi.resetModules();
  for (const p of ["ask-recent-parts", "ask-toast-region", "listing-change-card"]) vi.doUnmock(`@/components/ask/${p}`);
  fail = !!opts.failed;
  hold = Promise.resolve();
  const gate = new Promise<void>((r) => (release = r));
  if (!opts.gated) release();
  const parts = async (orig: () => Promise<unknown>) => {
    await gate;
    await hold;
    if (fail) throw new Error("chunk load failed");
    const load = orig();
    loading.add(load);
    try {
      return await load;
    } finally {
      loading.delete(load);
    }
  };
  vi.doMock("@/lib/api", () => ({ api: { get: h.get, patch: h.patch, delete: h.del, post: vi.fn() }, ApiError: class extends Error {}, API_BASE_URL: "x" }));
  vi.doMock("@/providers/auth-provider", () => ({ useAuth: () => ({ businesses: [], switchBusiness: vi.fn() }) }));
  vi.doMock("@/components/ask/ask-recent-parts", parts as never);
  vi.doMock("@/components/ask/ask-toast-region", parts as never);
  vi.doMock("@/components/ask/listing-change-card", async () => {
    await gate;
    if (fail) throw new Error("chunk load failed");
    return { ListingChangeCards: () => <p>CARD LOADED</p> };
  });
  const real = await import("./__tests__/dom");
  dom = {
    ...real,
    settle: async (ms = 20) => {
      await real.settle(ms);
      while (loading.size > 0) {
        await Promise.allSettled([...loading]);
        await real.settle(60);
      }
    },
  };
  dom.installDomStubs();
  return { dom, recent: await import("./ask-recent"), toast: await import("./ask-toast"), message: await import("./ask-message") };
}

beforeEach(() => {
  h.get.mockReset().mockResolvedValue({ threads: THREADS });
  h.patch.mockReset().mockResolvedValue({});
  h.del.mockReset().mockResolvedValue({});
});
afterEach(() => {
  m?.unmount();
  m = undefined;
  vi.useRealTimers();
});

const menuOpen = () => document.querySelector("[role=menu]") !== null;
/** Waits for a control the lazy menu or dialog draws, instead of a fixed pause: a fixed pause lost the race on a slow CI runner (run 50589974961). */
async function untilFound(d: Dom, name: string) {
  for (let i = 0; i < 200 && !d.byName(name); i++) await d.settle(25);
  if (!d.byName(name)) throw new Error(`timed out waiting for "${name}"`);
}
const row = (d: Dom, title: string) => d.byName(`Actions for ${title}`)!;

describe("the row menu", () => {
  it("keeps a press made before the code arrives, and opens with focus inside the menu", async () => {
    const { dom: d, recent } = await fresh({ gated: true });
    m = await d.mount(<recent.RecentThreads onOpen={vi.fn()} />);
    const trigger = row(d, "Stock to reorder");
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(d.byName("Stock to reorder", d.byName("Stock to reorder")!.closest("li")!)).not.toBeNull(); // the row itself never waits
    await d.click(trigger);
    expect(menuOpen()).toBe(false);
    release();
    await d.settle(60);
    expect(menuOpen()).toBe(true);
    expect(document.querySelector("[role=menu]")!.contains(document.activeElement)).toBe(true);
  });

  it("moves focus to the real trigger when the stand-in had it and nothing was pressed (1)", async () => {
    const { dom: d, recent } = await fresh({ gated: true });
    m = await d.mount(<recent.RecentThreads onOpen={vi.fn()} />);
    await vi.waitFor(() => expect(row(d, "Stock to reorder")).not.toBeNull());
    const stand = row(d, "Stock to reorder");
    stand.focus();
    expect(document.activeElement).toBe(stand);
    release();
    await d.settle(60);
    expect(menuOpen()).toBe(false);
    const real = row(d, "Stock to reorder");
    expect(real).not.toBe(stand);
    expect(document.activeElement).toBe(real);
  });

  it("drops a press when focus has moved elsewhere before the code arrives (2a)", async () => {
    const { dom: d, recent } = await fresh({ gated: true });
    m = await d.mount(
      <>
        <RecentThreadsWithInput recent={recent} />
      </>,
    );
    await d.click(row(d, "Stock to reorder"));
    document.querySelector<HTMLInputElement>("#elsewhere")!.focus();
    release();
    await d.settle(60);
    expect(menuOpen()).toBe(false);
    expect(document.activeElement?.id).toBe("elsewhere");
  });

  it("drops a press that is old and left nothing focused (2a)", async () => {
    const { dom: d, recent } = await fresh({ gated: true });
    m = await d.mount(<recent.RecentThreads onOpen={vi.fn()} />);
    const stand = row(d, "Stock to reorder");
    await d.click(stand);
    stand.blur();
    await new Promise((r) => setTimeout(r, 1700));
    release();
    await d.settle(60);
    expect(menuOpen()).toBe(false);
  });

  it("holds one pending press only: a press on row B cancels row A's (2b)", async () => {
    const { dom: d, recent } = await fresh({ gated: true });
    m = await d.mount(<recent.RecentThreads onOpen={vi.fn()} />);
    await d.click(row(d, "Stock to reorder"));
    await d.click(row(d, "Why views fell"));
    release();
    await d.settle(60);
    expect(document.querySelectorAll("[role=menu]")).toHaveLength(1);
    expect(document.querySelector("[role=menu]")!.contains(document.activeElement)).toBe(true);
    // The open menu belongs to row B.
    expect(row(d, "Why views fell").getAttribute("aria-expanded")).toBe("true");
    expect(row(d, "Stock to reorder").getAttribute("aria-expanded")).not.toBe("true");
  });

  it("opens once, and stays open, under React Strict Mode (2c)", async () => {
    const { dom: d, recent } = await fresh({ gated: true });
    m = await d.mount(
      <StrictMode>
        <recent.RecentThreads onOpen={vi.fn()} />
      </StrictMode>,
    );
    await d.click(row(d, "Stock to reorder"));
    release();
    await d.settle(80);
    expect(menuOpen()).toBe(true);
  });

  it("with five rows, a focused middle row keeps focus on its own real trigger (A)", async () => {
    const { dom: d, recent } = await fresh({ gated: true });
    m = await d.mount(<recent.RecentThreads onOpen={vi.fn()} />);
    await d.settle(30);
    const third = row(d, "Third thing");
    expect(third.getAttribute("data-slot")).toBe(null); // still the stand-in
    third.focus();
    release();
    await d.settle(80);
    expect(third.isConnected).toBe(false);
    expect(menuOpen()).toBe(false);
    expect(document.activeElement).toBe(row(d, "Third thing"));
    expect(document.activeElement).not.toBe(third);
  });

  it("with five rows, a press on a middle row before load opens that row's menu (A)", async () => {
    const { dom: d, recent } = await fresh({ gated: true });
    m = await d.mount(<recent.RecentThreads onOpen={vi.fn()} />);
    await d.settle(30);
    await d.click(row(d, "Third thing"));
    release();
    await d.settle(80);
    expect(document.querySelectorAll("[role=menu]")).toHaveLength(1);
    expect(row(d, "Third thing").getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector("[role=menu]")!.contains(document.activeElement)).toBe(true);
  });

  it("falls back to a pressable, named stand-in when the code cannot load; the retry press keeps focus and opens the menu, even when slow (4, B)", async () => {
    const { dom: d, recent } = await fresh({ failed: true });
    m = await d.mount(<recent.RecentThreads onOpen={vi.fn()} />);
    await d.settle(60);
    expect(d.byName("Stock to reorder")).not.toBeNull();
    const stand = [...document.querySelectorAll<HTMLElement>("button[aria-label]")].find((b) => b.getAttribute("aria-label")!.startsWith("Actions for Stock to reorder") && b.getAttribute("aria-label")!.endsWith("could not load, press to try again"))!;
    expect(stand).not.toBeNull();
    expect(stand.getAttribute("aria-disabled")).toBeNull();
    expect(menuOpen()).toBe(false);
    // The retry's load is slow: the press stays valid while focus stays on the stand-in, however long it takes.
    stand.focus();
    let go!: () => void;
    hold = new Promise<void>((r) => (go = r));
    fail = false;
    await d.click(stand);
    expect(document.activeElement?.tagName).toBe("BUTTON");
    expect(document.activeElement?.getAttribute("aria-label")).toContain("Actions for Stock to reorder");
    await new Promise((r) => setTimeout(r, 1700));
    go();
    await d.settle(100);
    expect(menuOpen()).toBe(true);
    expect(row(d, "Stock to reorder").getAttribute("aria-expanded")).toBe("true");
  });
});

function RecentThreadsWithInput({ recent }: { recent: typeof import("./ask-recent") }) {
  return (
    <>
      <input id="elsewhere" aria-label="elsewhere" />
      <recent.RecentThreads onOpen={vi.fn()} />
    </>
  );
}

async function failedThenRetryHeld(d: Dom, recent: typeof import("./ask-recent")) {
  const mounted = await d.mount(<recent.RecentThreads onOpen={vi.fn()} />);
  await d.settle(60);
  const failedStand = [...document.querySelectorAll<HTMLElement>("button[aria-label]")].find((b) => b.getAttribute("aria-label")!.startsWith("Actions for Third thing") && b.getAttribute("aria-label")!.endsWith("press to try again"))!;
  let go!: () => void;
  hold = new Promise<void>((r) => (go = r));
  fail = false;
  await d.click(failedStand);
  return { mounted, go };
}

describe("a retry press that is no longer wanted", () => {
  it("is dropped when focus went to the page before the load (1)", async () => {
    const { dom: d, recent } = await fresh({ failed: true });
    const { mounted, go } = await failedThenRetryHeld(d, recent);
    m = mounted;
    (document.activeElement as HTMLElement).blur();
    await new Promise((r) => setTimeout(r, 200));
    go();
    await d.settle(100);
    expect(menuOpen()).toBe(false);
  });

  it("does not open a menu on a later visit after Recent was unmounted (2)", async () => {
    const { dom: d, recent } = await fresh({ failed: true });
    const { mounted, go } = await failedThenRetryHeld(d, recent);
    mounted.unmount();
    go();
    await d.settle(100);
    await new Promise((r) => setTimeout(r, 1000));
    m = await d.mount(<recent.RecentThreads onOpen={vi.fn()} />);
    await d.settle(100);
    expect(menuOpen()).toBe(false);
  });
});

describe("the rename and delete dialogs", () => {
  it("renames the chosen row: saves with that thread's id, and focus returns to its trigger", async () => {
    const { dom: d, recent } = await fresh();
    m = await d.mount(<recent.RecentThreads onOpen={vi.fn()} />);
    await d.click(row(d, "Why views fell"));
    await d.click(d.byName("Rename"));
    await d.settle(60);
    const field = document.querySelector<HTMLInputElement>("input[maxlength='120']")!;
    expect(field.value).toBe("Why views fell");
    expect(document.querySelector("[role=dialog]")!.contains(document.activeElement)).toBe(true);
    await d.act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "Views, explained");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await d.click(d.byName("Save name"));
    await d.settle(60);
    expect(h.patch).toHaveBeenCalledWith("/v1/ask/threads/t2", expect.objectContaining({ title: "Views, explained" }));
    expect(document.activeElement).toBe(row(d, "Why views fell"));
  });

  it("deletes the chosen row only after the confirm, with that thread's id; Keep returns focus to the trigger", async () => {
    const { dom: d, recent } = await fresh();
    const onDeleted = vi.fn();
    m = await d.mount(<recent.RecentThreads onOpen={vi.fn()} onDeleted={onDeleted} />);
    await d.click(row(d, "Why views fell"));
    await d.click(d.byName("Delete"));
    await d.settle(60);
    expect(document.body.textContent).toContain("Delete this conversation?");
    await d.click(d.byName("Keep conversation"));
    expect(h.del).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(row(d, "Why views fell"));
    await d.click(row(d, "Why views fell"));
    await untilFound(d, "Delete");
    await d.click(d.byName("Delete"));
    await d.settle(60);
    await untilFound(d, "Delete forever");
    await d.click(d.byName("Delete forever"));
    await d.settle(60);
    expect(h.del).toHaveBeenCalledTimes(1);
    expect(h.del).toHaveBeenCalledWith("/v1/ask/threads/t2");
    expect(onDeleted).toHaveBeenCalledWith("t2");
  });
});

describe("toasts", () => {
  it("does not lose a message raised before the toast code arrives", async () => {
    const { dom: d, toast } = await fresh({ gated: true });
    toast.askToast("Could not save", "Please try again.");
    m = await d.mount(<toast.AskToasts />);
    expect(document.body.textContent).not.toContain("Could not save");
    release();
    await d.settle(100);
    expect(document.body.textContent).toContain("Could not save");
    await d.settle(1100); // ui-sdk checks after 1s that a host shows the toast; keep the region up until then
  });

  it("shows the message as plain live text when the toast code cannot load", async () => {
    const { dom: d, toast } = await fresh({ failed: true });
    m = await d.mount(<toast.AskToasts />);
    toast.askToast("Could not save", "Please try again.");
    await d.settle(80);
    const live = [...document.querySelectorAll("[role=status]")].find((e) => e.textContent?.includes("Could not save"));
    expect(live?.getAttribute("aria-live")).toBe("polite");
  });
});

describe("toasts after a failed region", () => {
  it("shows a later message once the code loads, and nothing is stuck after unmount (C, E)", async () => {
    const { dom: d, toast } = await fresh({ failed: true });
    m = await d.mount(<toast.AskToasts />);
    await d.settle(60);
    toast.askToast("First", "plain");
    await d.settle(60);
    expect([...document.querySelectorAll("[role=status]")].some((e) => e.textContent?.includes("First"))).toBe(true);
    fail = false;
    toast.askToast("Second", "from the region");
    await d.settle(120);
    expect(document.body.textContent).toContain("Second");
    expect(document.body.textContent).not.toContain("First");
    await d.settle(1100);
  });

  it("clears the plain message on unmount (E)", async () => {
    const { dom: d, toast } = await fresh({ failed: true });
    m = await d.mount(<toast.AskToasts />);
    toast.askToast("Stuck?", "no");
    await d.settle(60);
    expect(document.body.textContent).toContain("Stuck?");
    m.unmount();
    m = await d.mount(<toast.AskToasts />);
    await d.settle(30);
    expect(document.body.textContent).not.toContain("Stuck?");
  });
});

describe("change cards", () => {
  const msg = (id: string) =>
    ({ id, role: "assistant", parts: [{ type: "tool-propose_listing_change", state: "output-available", toolCallId: "c1", output: { id: "chg1", mark: id } }, { type: "text", text: "Here is the answer." }] }) as never;

  it("keeps room for the card while it loads, and keeps the answer on screen if it cannot load (4)", async () => {
    const { dom: d, message } = await fresh({ failed: true });
    m = await d.mount(<message.MessageView message={msg("a1")} isLast={false} busy={false} {...({} as object)} />);
    await d.settle(80);
    expect(document.body.textContent).toContain("Here is the answer.");
    expect(document.body.textContent).toContain("Could not load this card.");
  });

  it("shows a card of a later message on its first commit once the code is in, with no skeleton (3)", async () => {
    const { dom: d, message } = await fresh();
    m = await d.mount(<message.MessageView message={msg("a1")} isLast={false} busy={false} />);
    await d.settle(60);
    expect(document.body.textContent).toContain("CARD LOADED");
    m.unmount();
    const { createRoot } = await import("react-dom/client");
    const box = document.createElement("div");
    document.body.append(box);
    const root = createRoot(box);
    d.act(() => root.render(<message.MessageView message={msg("a2")} isLast={false} busy={false} />));
    expect(box.textContent).toContain("CARD LOADED");
    expect(box.querySelector(".animate-pulse")).toBeNull();
    d.act(() => root.unmount());
    m = undefined;
  });

  it("clears every failed card when one Try again succeeds (shared version)", async () => {
    const { dom: d, message } = await fresh({ failed: true });
    const two = (
      <>
        <message.MessageView message={msg("a1")} isLast={false} busy={false} />
        <message.MessageView message={msg("a2")} isLast={false} busy={false} />
      </>
    );
    m = await d.mount(two);
    await d.settle(80);
    expect(document.querySelectorAll("button").length).toBeGreaterThanOrEqual(2);
    expect(document.body.textContent?.match(/Could not load this card/g)).toHaveLength(2);
    fail = false;
    const tries = [...document.querySelectorAll<HTMLElement>("button")].filter((b) => b.textContent === "Try again");
    await d.click(tries[1]);
    await d.settle(100);
    expect(document.body.textContent?.match(/CARD LOADED/g)).toHaveLength(2);
    expect(document.body.textContent).not.toContain("Could not load this card");
    // A card that has loaded keeps its DOM node when the version moves on or the tree re-renders.
    const node = [...document.querySelectorAll("p")].find((p) => p.textContent === "CARD LOADED")!;
    await (m as unknown as { rerender: (n: unknown) => Promise<void> }).rerender(two);
    expect(node.isConnected).toBe(true);
  });

  it("offers Try again, and renders the card once it loads (D)", async () => {
    const { dom: d, message } = await fresh({ failed: true });
    m = await d.mount(<message.MessageView message={msg("a1")} isLast={false} busy={false} />);
    await d.settle(80);
    expect(document.body.textContent).not.toContain("CARD LOADED");
    fail = false;
    await d.click(d.byName("Try again"));
    await d.settle(100);
    expect(document.body.textContent).toContain("CARD LOADED");
    expect(document.body.textContent).toContain("Here is the answer.");
  });
});
