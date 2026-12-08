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
];

type Dom = typeof import("./__tests__/dom");
let dom: Dom;
let m: { unmount: () => void } | undefined;
let release: () => void;
let fail: boolean;

async function fresh(opts: { gated?: boolean; failed?: boolean } = {}) {
  vi.resetModules();
  for (const p of ["ask-recent-parts", "ask-toast-region", "listing-change-card"]) vi.doUnmock(`@/components/ask/${p}`);
  fail = !!opts.failed;
  const gate = new Promise<void>((r) => (release = r));
  if (!opts.gated) release();
  const parts = async (orig: () => Promise<unknown>) => {
    await gate;
    if (fail) throw new Error("chunk load failed");
    return orig();
  };
  vi.doMock("@/lib/api", () => ({ api: { get: h.get, patch: h.patch, delete: h.del, post: vi.fn() }, ApiError: class extends Error {}, API_BASE_URL: "x" }));
  vi.doMock("@/providers/auth-provider", () => ({ useAuth: () => ({ businesses: [], switchBusiness: vi.fn() }) }));
  vi.doMock("@/components/ask/ask-recent-parts", parts as never);
  vi.doMock("@/components/ask/ask-toast-region", parts as never);
  vi.doMock("@/components/ask/listing-change-card", parts as never);
  dom = await import("./__tests__/dom");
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

  it("falls back to a disabled-looking stand-in when the code cannot load, retries on the next press, and keeps the list on screen (4)", async () => {
    const { dom: d, recent } = await fresh({ failed: true });
    m = await d.mount(<recent.RecentThreads onOpen={vi.fn()} />);
    await d.settle(60);
    expect(d.byName("Stock to reorder")).not.toBeNull();
    const stand = row(d, "Stock to reorder");
    expect(stand.getAttribute("aria-disabled")).toBe("true");
    expect(menuOpen()).toBe(false);
    fail = false;
    await d.click(stand);
    await d.settle(80);
    expect(row(d, "Stock to reorder").getAttribute("aria-disabled")).toBeNull();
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
    await d.click(d.byName("Delete"));
    await d.settle(60);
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
});
