// @vitest-environment jsdom
/** The Create page keeps the address's other parameters when the draft's id is added or taken off. */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ replace: vi.fn(), query: "text=Hello&label=Idea", onBatch: undefined as undefined | ((id: string | null, o?: { keepDrafts?: boolean }) => void), seedText: "" as string, link: undefined as undefined | { id: string; onSeed: (s: { text: string; channel: string | null; title: string }) => void; onBatch: (id: string) => void }, step: undefined as undefined | { channel: string | null; item: string | null; onItem: (id: string | null) => void; onNew: () => void }, channel: undefined as string | null | undefined }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(h.query),
  useRouter: () => ({ replace: h.replace }),
  usePathname: () => "/dashboard/content/create",
}));
vi.mock("@/components/content/create/create-workspace", () => ({
  CreateWorkspace: ({ onBatch, channel, seedText }: { onBatch: (id: string | null, o?: { keepDrafts?: boolean }) => void; channel?: string | null; seedText: string }) => {
    h.onBatch = onBatch;
    h.seedText = seedText;
    h.channel = channel;
    return null;
  },
}));
vi.mock("@/components/content/create/draft-link", () => ({
  DraftLink: (p: NonNullable<typeof h.link>) => {
    h.link = p;
    return null;
  },
}));
vi.mock("@/components/content/create/tiktok-step", () => ({
  TikTokStep: (p: NonNullable<typeof h.step>) => {
    h.step = p;
    return null;
  },
}));
vi.mock("@/components/dashboard/page-shell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, PageHeader: () => null }));

const { default: Page } = await import("./page");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Create page address", () => {
  it("adds and removes only `batch`, leaving `text` and `label` as they were", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<Page />));
    h.onBatch!("abc123");
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?text=Hello&label=Idea&batch=abc123", { scroll: false });
    h.query = "text=Hello&batch=abc123";
    await act(async () => root.render(<Page />));
    h.onBatch!(null);
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?text=Hello", { scroll: false });
    act(() => root.unmount());
  });

  it("★opening a draft from the list is ONE address change: ?batch=A&drafts=1 -> ?batch=B, and a new post drops the batch with it", async () => {
    h.query = "batch=A&drafts=1";
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<Page />));
    h.replace.mockClear();
    h.onBatch!("B");
    expect(h.replace).toHaveBeenCalledTimes(1);
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?batch=B", { scroll: false });
    h.replace.mockClear();
    h.onBatch!(null);
    expect(h.replace).toHaveBeenCalledTimes(1);
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create", { scroll: false });
    // a delete from the list leaves the batch but keeps the list open
    h.replace.mockClear();
    h.onBatch!(null, { keepDrafts: true });
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?drafts=1", { scroll: false });
    act(() => root.unmount());
  });

  it("★a seed belongs to ONE draft: ?draft=A seeds, opening a batch ends it, and a later ?draft=C is never filled with A's words", async () => {
    h.query = "draft=A";
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<Page />));
    await act(async () => h.link!.onSeed({ text: "Words of A", channel: null, title: "A" }));
    h.query = "";
    await act(async () => root.render(<Page />));
    expect(h.seedText).toBe("Words of A");
    // a batch opens: the seed is gone, and stays gone when the batch is left again
    h.query = "batch=B";
    await act(async () => root.render(<Page />));
    expect(h.seedText).toBe("");
    h.query = "";
    await act(async () => root.render(<Page />));
    expect(h.seedText).toBe("");
    // another draft arrives while an old seed was still held: it is not shown for C
    await act(async () => h.link === undefined);
    h.query = "draft=C";
    await act(async () => root.render(<Page />));
    expect(h.link!.id).toBe("C");
    await act(async () => h.link!.onSeed({ text: "Words of C", channel: null, title: "C" }));
    h.query = "";
    await act(async () => root.render(<Page />));
    expect(h.seedText).toBe("Words of C");
    act(() => root.unmount());
  });

  it("passes ?channel to the workspace and the TikTok step, and moves the TikTok step in the address while keeping the other parameters", async () => {
    h.query = "text=Hello&channel=tiktok";
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<Page />));
    expect(h.channel).toBe("tiktok");
    expect(h.step).toMatchObject({ channel: "tiktok", item: null });
    h.step!.onItem("saved9");
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?text=Hello&item=saved9", { scroll: false });
    h.step!.onItem(null);
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?text=Hello", { scroll: false });
    h.step!.onNew();
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?text=Hello&channel=tiktok", { scroll: false });
    act(() => root.unmount());
  });
});
