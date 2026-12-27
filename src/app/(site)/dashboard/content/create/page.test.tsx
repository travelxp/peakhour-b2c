// @vitest-environment jsdom
/** The Create page keeps the address's other parameters when the draft's id is added or taken off. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

const h = vi.hoisted(() => ({ toastError: vi.fn(), forIdea: vi.fn(), replace: vi.fn(), query: "text=Hello&label=Idea", onBatch: undefined as undefined | ((id: string | null, o?: { keepDrafts?: boolean }) => void), seedText: "" as string, link: undefined as undefined | { id: string; onSeed: (s: { text: string; channel: string | null; title: string }) => void; onBatch: (id: string) => void }, step: undefined as undefined | { channel: string | null; item: string | null; onItem: (id: string | null) => void; onNew: () => void }, channel: undefined as string | null | undefined, ideaId: undefined as string | null | undefined }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(h.query),
  useRouter: () => ({ replace: h.replace }),
  usePathname: () => "/dashboard/content/create",
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz1" } }) }));
vi.mock("sonner", () => ({ toast: { error: (m: string) => h.toastError(m), info: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/api/content-create", () => ({ contentCreate: { forIdea: h.forIdea } }));
vi.mock("@/components/content/create/create-workspace", () => ({
  CreateWorkspace: ({ onBatch, channel, seedText, ideaId }: { onBatch: (id: string | null, o?: { keepDrafts?: boolean }) => void; channel?: string | null; seedText: string; ideaId?: string | null }) => {
    h.ideaId = ideaId;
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
let qc: QueryClient;
beforeEach(() => { qc = new QueryClient({ defaultOptions: { queries: { retry: false } } }); h.forIdea.mockReset(); h.toastError.mockReset(); h.replace.mockClear(); h.ideaId = undefined; });

describe("Create page address", () => {
  it("adds `batch` and keeps the seed; leaving the draft takes `batch` and the seed (`text`, `label`) off together", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
    h.onBatch!("abc123");
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?text=Hello&label=Idea&batch=abc123", { scroll: false });
    h.query = "text=Hello&batch=abc123";
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
    h.onBatch!(null);
    // ★leaving the draft also ends the seed (`text`, `label`) and the idea: they are not the next post's
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create", { scroll: false });
    act(() => root.unmount());
  });

  it("★opening a draft from the list is ONE address change: ?batch=A&drafts=1 -> ?batch=B, and a new post drops the batch with it", async () => {
    h.query = "batch=A&drafts=1";
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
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
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
    await act(async () => h.link!.onSeed({ text: "Words of A", channel: null, title: "A" }));
    h.query = "";
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
    expect(h.seedText).toBe("Words of A");
    // a batch opens: the seed is gone, and stays gone when the batch is left again
    h.query = "batch=B";
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
    expect(h.seedText).toBe("");
    h.query = "";
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
    expect(h.seedText).toBe("");
    // another draft arrives while an old seed was still held: it is not shown for C
    await act(async () => h.link === undefined);
    h.query = "draft=C";
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
    expect(h.link!.id).toBe("C");
    await act(async () => h.link!.onSeed({ text: "Words of C", channel: null, title: "C" }));
    h.query = "";
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
    expect(h.seedText).toBe("Words of C");
    act(() => root.unmount());
  });

  it("passes ?channel to the workspace and the TikTok step, and moves the TikTok step in the address while keeping the other parameters", async () => {
    h.query = "text=Hello&channel=tiktok";
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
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

describe("Create with ?idea= (Plan's Write it): one open draft per idea", () => {
  const IDEA = "a1b2c3d4e5f60718293a4b5c";
  async function render() {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    return root;
  }
  it("an idea with an open draft opens that draft (batch added, the seed words kept in the address)", async () => {
    h.query = `text=Hello&label=Idea&idea=${IDEA}`;
    h.forIdea.mockResolvedValue({ id: "bbbbbbbbbbbbbbbbbbbbbbbb" });
    const root = await render();
    expect(h.forIdea).toHaveBeenCalledWith(IDEA);
    expect(h.replace).toHaveBeenCalledWith(`/dashboard/content/create?text=Hello&label=Idea&idea=${IDEA}&batch=bbbbbbbbbbbbbbbbbbbbbbbb`, { scroll: false });
    act(() => root.unmount());
  });
  it("an idea with no draft starts the page as usual and hands the idea to the workspace", async () => {
    h.query = `text=Hello&idea=${IDEA}`;
    h.forIdea.mockResolvedValue({ id: null });
    const root = await render();
    expect(h.replace).not.toHaveBeenCalled();
    expect(h.ideaId).toBe(IDEA);
    act(() => root.unmount());
  });
  it("★an idea whose open draft is someone else's (409) is told once, in their words; no draft opens, and the workspace mounts UNTIED (ideaId null) so the typed words save as a draft of their own", async () => {
    h.query = `text=Hello&idea=${IDEA}`;
    h.forIdea.mockRejectedValue(new ApiError("CONFLICT", "Priya Shah is writing this idea.", 409));
    const root = await render();
    expect(h.toastError).toHaveBeenCalledTimes(1);
    expect(h.toastError).toHaveBeenCalledWith("Priya Shah is writing this idea.");
    expect(h.replace).not.toHaveBeenCalled();
    expect(h.ideaId).toBeNull();
    act(() => root.unmount());
  });
  it("★\"Write another post\" (leaving the idea's draft) drops the idea, its words and its label from the address", async () => {
    h.query = `text=Hello&label=Idea&photo=${encodeURIComponent("https://m.test/p.png")}&idea=${IDEA}&batch=bbbbbbbbbbbbbbbbbbbbbbbb`;
    const root = await render();
    h.onBatch!(null);
    // the seed's photo goes with the rest: it is not the next post's
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create", { scroll: false });
    act(() => root.unmount());
  });
  it("★a lookup that FAILED (not the 409) is an error with Retry, not 'no draft': the box is not shown and nothing is started", async () => {
    h.query = `text=Hello&idea=${IDEA}`;
    h.forIdea.mockRejectedValueOnce(new ApiError("INTERNAL", "boom", 500));
    const root = await render();
    expect(h.ideaId).toBeUndefined();
    expect(document.body.textContent).toContain("Try again");
    h.forIdea.mockResolvedValueOnce({ id: null });
    await act(async () => { (([...document.querySelectorAll("button")].find((b) => /try again/i.test(b.textContent ?? ""))) as HTMLButtonElement).click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(h.forIdea).toHaveBeenCalledTimes(2);
    expect(h.ideaId).toBe(IDEA);
    act(() => root.unmount());
  });
  it("★a REFETCH of the lookup never unmounts a workspace that is already showing (only the first answer after mount counts)", async () => {
    h.query = `text=Hello&idea=${IDEA}`;
    h.forIdea.mockResolvedValue({ id: null });
    const root = await render();
    expect(h.ideaId).toBe(IDEA);
    h.forIdea.mockResolvedValue({ id: "cccccccccccccccccccccccc" });
    await act(async () => { await qc.refetchQueries({ queryKey: ["content-create-idea-draft"] }); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(h.replace).not.toHaveBeenCalled();
    expect(h.ideaId).toBe(IDEA);
    act(() => root.unmount());
  });
  it("★a cached lookup of an earlier visit is never acted on: only an answer fetched after this mount counts", async () => {
    h.query = `text=Hello&idea=${IDEA}`;
    qc.setQueryData(["content-create-idea-draft", "biz1", IDEA], { id: "dddddddddddddddddddddddd" });
    h.forIdea.mockResolvedValue({ id: null });
    const root = await render();
    expect(h.forIdea).toHaveBeenCalledTimes(1);
    expect(h.replace).not.toHaveBeenCalledWith(expect.stringContaining("dddddddddddddddddddddddd"), expect.anything());
    expect(h.ideaId).toBe(IDEA);
    act(() => root.unmount());
  });
  it("★a failed lookup is shown as an error only while the page is waiting on an idea (the same gate as the hold): once a draft is in the address the error is gone", async () => {
    h.query = `text=Hello&idea=${IDEA}`;
    h.forIdea.mockRejectedValue(new ApiError("INTERNAL", "boom", 500));
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(document.body.textContent).toContain("Try again");
    h.query = `text=Hello&idea=${IDEA}&batch=A`;
    await act(async () => root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>));
    expect(document.body.textContent).not.toContain("Try again");
    expect(h.ideaId).toBe(IDEA);
    act(() => root.unmount());
  });
  it("★the workspace is held while the idea is being looked up", async () => {
    h.query = `text=Hello&idea=${IDEA}`;
    h.forIdea.mockReturnValue(new Promise(() => undefined));
    const root = await render();
    expect(h.ideaId).toBeUndefined();
    act(() => root.unmount());
  });
  it("a draft already in the address is not looked up again, and a malformed idea id is ignored", async () => {
    h.query = `batch=A&idea=${IDEA}`;
    let root = await render();
    expect(h.forIdea).not.toHaveBeenCalled();
    act(() => root.unmount());
    h.query = "idea=not-an-id";
    root = await render();
    expect(h.forIdea).not.toHaveBeenCalled();
    expect(h.ideaId).toBeNull();
    act(() => root.unmount());
  });
});
