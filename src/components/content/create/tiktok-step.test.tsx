// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/** TikTok inside Create: `?channel=tiktok` opens the caption and media step and goes on to the choices once saved; `?item=<id>` opens the choices of a saved post. */
const h = vi.hoisted(() => ({ avail: true, loading: false, availError: false, single: { isSuccess: false, isError: false, data: undefined, error: null } as { isSuccess: boolean; isError: boolean; data?: { item: Record<string, unknown> }; error: unknown }, singleAsked: [] as Array<{ id: string | null; enabled: boolean }> }));
vi.mock("@/hooks/use-tiktok-content", () => ({
  useTikTokAvailable: () => ({ available: h.avail, loading: h.loading, error: h.availError, refetch: vi.fn() }),
  useTikTokItems: () => ({ isSuccess: true, isError: false, data: { items: [{ _id: "a1", status: "needs_action", payload: { text: "Loaf" }, attempts: [{ errorCode: "tiktok_privacy_required" }] }, { _id: "old", status: "cancelled", cancellationReason: "superseded_by_reschedule", payload: { text: "Loaf" } }, { _id: "pub", status: "published", externalUrl: "https://tiktok.com/x", payload: { text: "Loaf" } }] } }),
  useTikTokItem: (id: string | null, enabled: boolean) => { h.singleAsked.push({ id, enabled }); return enabled ? h.single : { isSuccess: false, isError: false, data: undefined, error: null }; },
}));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) => (open ? <div data-testid="note">{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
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
beforeEach(() => { h.avail = true; h.loading = false; h.availError = false; h.single = { isSuccess: false, isError: false, data: undefined, error: null }; h.singleAsked.length = 0; onItem.mockReset(); onNew.mockReset(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const mount = (channel: string | null, item: string | null) => act(async () => root.render(<TikTokStep channel={channel} item={item} onItem={onItem} onNew={onNew} />));
const press = (label: string) => act(async () => { [...host.querySelectorAll("button")].find((b) => b.textContent === label)!.click(); });

describe("the TikTok step in Create", () => {
  it("shows nothing for an ordinary Create link, and nothing while the answer on TikTok is still loading", async () => {
    await mount(null, null);
    expect(host.innerHTML).toBe("");
    h.avail = false;
    h.loading = true;
    await mount("tiktok", "a1");
    expect(host.innerHTML).toBe("");
  });

  it("a TikTok link with TikTok not connected says so, never nothing", async () => {
    h.avail = false;
    await mount(null, "a1");
    expect(host.querySelector('[data-testid="note"]')?.textContent).toContain("TikTok is not connected");
    await press("Close");
    expect(onItem).toHaveBeenCalledWith(null);
    await mount("tiktok", null);
    expect(host.querySelector('[data-testid="note"]')?.textContent).toContain("TikTok is not connected");
    h.availError = true;
    await mount("tiktok", null);
    expect(host.querySelector('[data-testid="note"]')?.textContent).toContain("could not be opened");
  });

  it("a post read by its id that is not a TikTok post is not opened: This post could not be found", async () => {
    h.single = { isSuccess: true, isError: false, data: { item: { _id: "li1", channel: "linkedin", status: "queued", payload: { text: "Not tiktok" } } }, error: null };
    await mount(null, "li1");
    expect(host.querySelector('[data-testid="post-sheet"]')).toBeNull();
    expect(host.querySelector('[data-testid="note"]')?.textContent).toContain("This post could not be found");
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

  it("a published post gets a note, not the choices sheet", async () => {
    await mount(null, "pub");
    expect(host.querySelector('[data-testid="post-sheet"]')).toBeNull();
    expect(host.querySelector('[data-testid="note"]')?.textContent).toContain("Published");
  });

  it("a post the list does not hold is read by its id, and its choices open when it still waits for them", async () => {
    h.single = { isSuccess: true, isError: false, data: { item: { _id: "far", channel: "tiktok", status: "queued", payload: { text: "Later" } } }, error: null };
    await mount(null, "far");
    expect(h.singleAsked.some((a) => a.id === "far" && a.enabled)).toBe(true);
    expect(host.querySelector('[data-testid="post-sheet"]')?.textContent).toContain("far");
  });

  it("a post in the list is not read again by its id", async () => {
    await mount(null, "a1");
    expect(h.singleAsked.every((a) => !a.enabled)).toBe(true);
  });

  it("a post that is not this business's says so instead of showing nothing", async () => {
    const { ApiError } = await import("@/lib/api");
    h.single = { isSuccess: false, isError: true, data: undefined, error: new ApiError("ITEM_NOT_FOUND", "Item not found", 404) };
    await mount(null, "gone");
    expect(host.querySelector('[data-testid="note"]')?.textContent).toContain("This post could not be found");
    expect(host.querySelector('[data-testid="post-sheet"]')).toBeNull();
    await press("Close");
    expect(onItem).toHaveBeenCalledWith(null);
  });

  it("a read that failed another way says it could not be opened, not that it is gone", async () => {
    const { ApiError } = await import("@/lib/api");
    h.single = { isSuccess: false, isError: true, data: undefined, error: new ApiError("X", "boom", 500) };
    await mount(null, "gone");
    expect(host.querySelector('[data-testid="note"]')?.textContent).toContain("could not be opened");
  });
});
