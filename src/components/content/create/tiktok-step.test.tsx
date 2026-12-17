// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/** TikTok inside Create: `?channel=tiktok` opens the caption and media step and goes on to the choices once saved; `?item=<id>` opens the choices of a saved post. */
const h = vi.hoisted(() => ({ avail: true }));
vi.mock("@/hooks/use-tiktok-content", () => ({
  useTikTokAvailable: () => ({ available: h.avail, loading: false, error: false, refetch: vi.fn() }),
  useTikTokItems: () => ({ data: { items: [{ _id: "a1", status: "needs_action", payload: { text: "Loaf" }, attempts: [{ errorCode: "tiktok_privacy_required" }] }, { _id: "old", status: "cancelled", cancellationReason: "superseded_by_reschedule", payload: { text: "Loaf" } }] } }),
}));
vi.mock("next/dynamic", () => ({
  default: (load: () => Promise<unknown>) => {
    const named = String(load).includes("post-sheet") && !String(load).includes("new-post") ? "post" : "new";
    return function Sheet(p: Record<string, unknown>) {
      return named === "post"
        ? (p.item ? <div data-testid="post-sheet">{(p.item as { _id: string })._id}<button onClick={() => (p.onNewPost as () => void)()}>again</button><button onClick={() => (p.onOpenChange as (o: boolean) => void)(false)}>close</button></div> : null)
        : (p.open ? <div data-testid="new-sheet"><button onClick={() => (p.onSaved as (id: string) => void)("saved9")}>saved</button><button onClick={() => (p.onOpenChange as (o: boolean) => void)(false)}>x</button></div> : null);
    };
  },
}));

const { TikTokStep } = await import("./tiktok-step");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
const onItem = vi.fn();
const onNew = vi.fn();
beforeEach(() => { h.avail = true; onItem.mockReset(); onNew.mockReset(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const mount = (channel: string | null, item: string | null) => act(async () => root.render(<TikTokStep channel={channel} item={item} onItem={onItem} onNew={onNew} />));
const press = (label: string) => act(async () => { [...host.querySelectorAll("button")].find((b) => b.textContent === label)!.click(); });

describe("the TikTok step in Create", () => {
  it("shows nothing for an ordinary Create link, or while TikTok is not open for the account", async () => {
    await mount(null, null);
    expect(host.innerHTML).toBe("");
    h.avail = false;
    await mount("tiktok", null);
    expect(host.innerHTML).toBe("");
  });

  it("?channel=tiktok opens the caption and media step; saving moves on to that post's choices, closing clears the link", async () => {
    await mount("tiktok", null);
    expect(host.querySelector('[data-testid="new-sheet"]')).not.toBeNull();
    await press("saved");
    expect(onItem).toHaveBeenCalledWith("saved9");
    await press("x");
    expect(onItem).toHaveBeenCalledWith(null);
  });

  it("?item=<id> opens the choices of that post, never of a copy a reschedule replaced or of an id it does not know", async () => {
    await mount(null, "a1");
    expect(host.querySelector('[data-testid="post-sheet"]')?.textContent).toContain("a1");
    await mount(null, "old");
    expect(host.querySelector('[data-testid="post-sheet"]')).toBeNull();
    await mount(null, "nope");
    expect(host.querySelector('[data-testid="post-sheet"]')).toBeNull();
  });

  it("'a new post' from the choices goes back to the caption step; closing clears the link", async () => {
    await mount(null, "a1");
    await press("again");
    expect(onNew).toHaveBeenCalled();
    await press("close");
    expect(onItem).toHaveBeenCalledWith(null);
  });
});
