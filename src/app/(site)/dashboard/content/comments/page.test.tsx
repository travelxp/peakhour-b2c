// @vitest-environment jsdom
/** Content > Comments: Hide, Unhide, Delete and replies on Facebook and Instagram comments, in the one queue. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mk = () => ({ owners: vi.fn(), posts: vi.fn(), comments: vi.fn(), replies: vi.fn(), reply: vi.fn(), hide: vi.fn(), remove: vi.fn() });
const engs = vi.hoisted(() => ({ facebook: undefined as unknown, instagram: undefined as unknown }));
const state = vi.hoisted(() => ({ role: "owner", channels: ["facebook"] as string[], params: new URLSearchParams() }));
vi.mock("@/lib/api/meta-engagement", () => ({ engagementFor: (c: "facebook" | "instagram") => engs[c] }));
const li = vi.hoisted(() => ({ interactions: vi.fn(), createComment: vi.fn(), identity: null as unknown }));
vi.mock("@/lib/api/linkedin-content", () => ({ linkedInContentApi: li }));
vi.mock("@/lib/api/x", () => ({ xApi: {} }));
vi.mock("@/lib/api/comments", () => ({ commentsApi: { states: vi.fn().mockResolvedValue({ states: [] }), setState: vi.fn().mockResolvedValue({}), handoff: vi.fn(), draft: vi.fn(), check: vi.fn().mockResolvedValue({ outcomes: [], peaks: 0, checked: 0 }), ready: vi.fn().mockResolvedValue({ replies: [] }), resolveReady: vi.fn() } }));
vi.mock("@/lib/api/saved-replies", () => ({ savedRepliesApi: { list: vi.fn().mockResolvedValue({ replies: [], truncated: false }), create: vi.fn(), update: vi.fn(), markUsed: vi.fn().mockResolvedValue({ counted: true }) } }));
vi.mock("@/hooks/use-home-summary", () => ({ useHomeSummary: () => ({ data: { channels: state.channels.map((key) => ({ key, health: "ok" })) }, isError: false }) }));
vi.mock("@/lib/content-console", () => ({ contentChannelKey: (k: string) => k, consolePriceOf: () => 0 }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => null }));
vi.mock("../linkedin/_components/composer-identity", () => ({ useLinkedInIdentity: () => ({ data: li.identity }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [{ _id: "o1", role: state.role }] }), useOptionalAuth: () => ({ org: { _id: "o1" }, orgs: [{ _id: "o1", role: state.role }] }) }));
vi.mock("@/hooks/use-control-plane", () => ({ CONTROL_PLANE_MEMBERS_KEY: "/v1/auth/team/members", useOrgMembers: () => ({ data: [{ userId: "u1", email: "m@t.in", name: "Meera Nair", role: "member", lastLoginAt: null, isOwner: false, areas: ["content"] }], isError: false, refetch: vi.fn() }) }));
vi.mock("@/components/console/channel-logo", () => ({ ChannelLogo: () => null }));
vi.mock("@/components/console/price-button", () => ({ PriceButton: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => state.params,
  usePathname: () => "/dashboard/content/comments",
  useRouter: () => ({ replace: (url: string) => { state.params = new URLSearchParams(url.split("?")[1] ?? ""); } }),
}));

import { ApiError } from "@/lib/api";
import ContentCommentsPage from "./page";
import { undoWindow } from "@/lib/comment-view";
import { commentsApi } from "@/lib/api/comments";
import { savedRepliesApi } from "@/lib/api/saved-replies";

const comment = (id: string, over: Record<string, unknown> = {}) => ({ id, text: `Text ${id}?`, createdTime: "2026-12-01T10:00:00Z", authorName: `Author ${id}`, isHidden: false, likeCount: 0, canHide: true, canRemove: true, replies: [], repliesCursor: null, ...over });
const deferred = () => { let resolve!: (v?: unknown) => void; let reject!: (e: unknown) => void; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

let host: HTMLDivElement;
let root: Root;
let qc: QueryClient;
const fb = () => engs.facebook as ReturnType<typeof mk>;
const ig = () => engs.instagram as ReturnType<typeof mk>;
function load(e: ReturnType<typeof mk>, comments: unknown[], owners = [{ id: "pg1", label: "Page One" }]) {
  e.owners.mockResolvedValue(owners);
  e.posts.mockResolvedValue([{ id: "p1", text: "Post", createdTime: "2026-12-01", commentCount: 1 }]);
  e.comments.mockResolvedValue({ comments, nextCursor: null });
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  undoWindow.ms = 0;
  li.identity = null; li.interactions.mockReset(); li.createComment.mockReset();
  vi.mocked(savedRepliesApi.list).mockResolvedValue({ replies: [], truncated: false });
  vi.mocked(savedRepliesApi.markUsed).mockClear();
  vi.mocked(commentsApi.check).mockClear();
  vi.mocked(commentsApi.ready).mockResolvedValue({ replies: [] });
  vi.mocked(commentsApi.states).mockResolvedValue({ states: [] });
  vi.mocked(commentsApi.setState).mockReset().mockResolvedValue({});
  vi.mocked(commentsApi.resolveReady).mockClear();
  state.role = "owner"; state.channels = ["facebook"]; state.params = new URLSearchParams();
  engs.facebook = mk(); engs.instagram = mk();
  load(fb(), [comment("c1")]);
  load(ig(), [comment("i1")]);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const render = () => root.render(<QueryClientProvider client={qc}><ContentCommentsPage /></QueryClientProvider>);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
async function mount() { await act(async () => { render(); }); await settle(); }
/** The page re-reads the address after a change to it; the test's router only records it. */
async function go(item: string | null) { state.params = new URLSearchParams(item ? `item=${item}` : ""); await act(async () => { render(); }); await settle(); }
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
const tip = () => document.querySelector("[data-slot=permission-tip]") as HTMLElement | null;
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const click = async (b: HTMLElement) => { await act(async () => { b.click(); }); await settle(); };
const type = async (value: string) => {
  const textarea = document.querySelector("textarea")!;
  await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!; set.call(textarea, value); textarea.dispatchEvent(new Event("input", { bubbles: true })); });
};
const chipText = (label: string) => [...document.querySelectorAll("[role=toolbar] button")].find((b) => b.textContent?.startsWith(label))?.textContent ?? "";
const detail = () => document.querySelector("section[aria-label^='Comment from']")?.getAttribute("aria-label");

describe("moderating a Facebook comment from the Comments queue", () => {
  it("names the permission only in a toggletip beside Hide and Delete, never in the reply area", async () => {
    await mount();
    expect(btn("Hide comment")).toBeTruthy();
    expect(btn("Delete comment")).toBeTruthy();
    expect(host.textContent).not.toContain("pages_manage_engagement");
    expect(host.textContent).not.toMatch(/permission you gave/);
    const actions = btn("Hide comment")!.parentElement!;
    expect(actions.contains(tip())).toBe(true);
    expect(document.querySelector("textarea")!.closest(".border-t")!.contains(tip())).toBe(false);
    await click(tip()!);
    expect(document.querySelector("[data-slot=popover-content]")?.textContent).toBe("Reply, hide, unhide and delete use the Facebook permission pages_manage_engagement.");
  });

  it("a comment that cannot be hidden or deleted but can be replied to still has the permission tip, once", async () => {
    load(fb(), [comment("c1", { canHide: false, canRemove: false })]);
    await mount();
    expect(btn("Hide comment")).toBeUndefined();
    expect(document.querySelectorAll("[data-slot=permission-tip]")).toHaveLength(1);
  });

  it("the tip is also on a hidden comment (one, even when it cannot be unhidden or deleted) and once for a comment with replies", async () => {
    load(fb(), [comment("c1", { isHidden: true, canHide: false, canRemove: false })]);
    state.params = new URLSearchParams("tab=hid");
    await mount();
    expect(document.querySelectorAll("[data-slot=permission-tip]")).toHaveLength(1);
  });
  it("one tip covers the replies' own Hide and Delete: no tip per reply", async () => {
    load(fb(), [comment("top", { replies: [comment("rep", { authorName: "Replier" }), comment("rep2", { authorName: "Other" })] })]);
    state.params = new URLSearchParams("tab=ans");
    await mount();
    expect(document.querySelectorAll("[data-slot=permission-tip]")).toHaveLength(1);
  });

  it("hides at once, before the api answers, and offers Unhide", async () => {
    fb().hide.mockReturnValue(new Promise(() => {}));
    await mount();
    await click(btn("Hide comment")!);
    expect(fb().hide).toHaveBeenCalledWith("pg1", "p1", "c1", true);
    expect(btn("Unhide comment")).toBeTruthy();
    expect(host.textContent).toContain("Hidden");
  });

  it("Unhide asks the api to show the comment again", async () => {
    load(fb(), [comment("c1", { isHidden: true })]);
    fb().hide.mockResolvedValue({ hidden: false });
    state.params = new URLSearchParams("tab=hid");
    await mount();
    await click(btn("Unhide comment")!);
    expect(fb().hide).toHaveBeenCalledWith("pg1", "p1", "c1", false);
    expect(btn("Hide comment")).toBeTruthy();
  });

  it("asks before deleting, and deletes only after the confirm", async () => {
    fb().remove.mockResolvedValue({ deleted: true });
    await mount();
    await click(btn("Delete comment")!);
    expect(document.body.textContent).toContain("Delete this comment?");
    expect(fb().remove).not.toHaveBeenCalled();
    await click([...document.querySelectorAll("[data-slot=confirm-action] button")].find((b) => b.textContent === "Delete comment") as HTMLElement);
    expect(fb().remove).toHaveBeenCalledWith("pg1", "p1", "c1");
    expect(host.textContent).toContain("Nothing waiting");
  });

  it("gives a member who is not an owner or admin no Reply, Hide or Delete", async () => {
    state.role = "viewer";
    await mount();
    expect(btn("Hide comment")).toBeUndefined();
    expect(btn("Delete comment")).toBeUndefined();
    expect(btn("Reply as Page")).toBeUndefined();
    expect(host.textContent).toContain("Only an owner or admin");
  });
});

describe("with two comments", () => {
  beforeEach(() => { load(fb(), [comment("a", { createdTime: "2026-12-01T10:00:00Z" }), comment("b", { createdTime: "2026-12-02T10:00:00Z" })]); });

  it("keeps showing the comment you hid, not the one that moves up", async () => {
    fb().hide.mockResolvedValue({ hidden: true });
    await mount();
    expect(detail()).toBe("Comment from Author a");
    await click(btn("Hide comment")!);
    expect(detail()).toBe("Comment from Author a");
    expect(btn("Unhide comment")).toBeTruthy();
  });

  it("a refused hide puts back only that comment, so another comment's hide stays", async () => {
    const a = deferred();
    fb().hide.mockImplementation((_o: string, _p: string, id: string) => (id === "a" ? a.promise : Promise.resolve({ hidden: true })));
    await mount();
    await click(btn("Hide comment")!); // a, still waiting for the api
    await go("facebook:b");
    await click(btn("Hide comment")!); // b, accepted
    await act(async () => { a.reject(new Error("refused")); });
    await settle();
    await go("facebook:a");
    expect(btn("Hide comment")).toBeTruthy(); // a is back to visible
    await go("facebook:b");
    expect(btn("Unhide comment")).toBeTruthy(); // b stayed hidden
  });

  it("marks a hidden comment in the list", async () => {
    fb().hide.mockResolvedValue({ hidden: true });
    await mount();
    await click(btn("Hide comment")!);
    const list = document.querySelector("ul[aria-label='Comments']")!;
    expect(list.textContent).toContain("Hidden");
  });
});

describe("Instagram", () => {
  beforeEach(() => { state.channels = ["instagram"]; });
  it("hides through the Instagram routes", async () => {
    ig().hide.mockResolvedValue({ hidden: true });
    await mount();
    expect(host.textContent).not.toContain("instagram_manage_comments");
    await click(tip()!);
    expect(document.querySelector("[data-slot=popover-content]")?.textContent).toContain("Instagram permission instagram_manage_comments");
    expect(document.querySelector("[data-slot=popover-content]")?.textContent).not.toContain("pages_manage_engagement");
    await click(btn("Hide comment")!);
    expect(ig().hide).toHaveBeenCalledWith("pg1", "p1", "i1", true);
    expect(fb().hide).not.toHaveBeenCalled();
  });
});

describe("Instagram reply wording", () => {
  beforeEach(() => { state.channels = ["instagram"]; });

  it("says which account the public reply goes out as, never Page, when the username is known", async () => {
    load(ig(), [comment("i1")], [{ id: "pg1", label: "@tablestory" }]);
    ig().reply.mockResolvedValue({ id: "r" });
    await mount();
    expect(host.textContent).toContain("Public reply as @tablestory");
    expect(host.textContent).not.toContain("Reply as Page");
    await type("Thanks");
    await click(btn("Send")!);
    expect(ig().reply).toHaveBeenCalledWith("pg1", "p1", "i1", "Thanks");
  });

  it("says your Instagram account when no username is known", async () => {
    load(ig(), [comment("i1")], [{ id: "pg1", label: "Table Story" }]);
    await mount();
    expect(host.textContent).toContain("Public reply as your Instagram account");
    expect(host.textContent).not.toContain("Instagram Page");
  });
});

describe("everything the business has", () => {
  it("moderates only the saved Page: no chip row of other accounts", async () => {
    await mount();
    expect(fb().owners).toHaveBeenCalled();
    expect(fb().comments.mock.calls.map((c: unknown[]) => c[0])).toEqual(["pg1"]);
    expect(host.textContent).not.toContain("All accounts");
  });

  it("asks a business with no saved Page to choose one, not an error", async () => {
    fb().owners.mockResolvedValue([]);
    await mount();
    expect(host.textContent).toContain("Choose your Facebook Page");
    expect(host.querySelector("a[href='/dashboard/integrations']")).toBeTruthy();
    expect(fb().posts).not.toHaveBeenCalled();
    expect(host.textContent).not.toContain("not counted");
  });

  it("one post whose comments fail leaves the rest, with a quiet note", async () => {
    fb().posts.mockResolvedValue([{ id: "p1", text: "A", createdTime: "x", commentCount: 1 }, { id: "p2", text: "B", createdTime: "x", commentCount: 1 }]);
    fb().comments.mockImplementation(async (_o: string, post: string) => { if (post === "p2") throw new Error("404"); return { comments: [comment("ok")], nextCursor: null }; });
    await mount();
    expect(document.querySelector("ul[aria-label='Comments']")!.textContent).toContain("Author ok");
    expect(host.textContent).toContain("Some comments could not be loaded");
    expect(host.textContent).not.toContain("not counted");
  });

  it("a reply is posted after the Undo window, moves the comment to Answered and does not reload the channel", async () => {
    fb().reply.mockResolvedValue({ id: "r" });
    await mount();
    await type("Thanks");
    await click(btn("Send")!);
    expect(fb().reply).toHaveBeenCalledWith("pg1", "p1", "c1", "Thanks");
    expect(fb().comments).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("Sent by you");
    expect(chipText("Answered")).toContain("1");
  });

  it("Undo takes a reply back before anything is posted", async () => {
    undoWindow.ms = 600;
    fb().reply.mockResolvedValue({ id: "r" });
    await mount();
    await type("Thanks");
    await act(async () => { btn("Send")!.click(); });
    await click(btn("Undo")!);
    await new Promise((r) => setTimeout(r, 30));
    expect(fb().reply).not.toHaveBeenCalled();
    expect(host.textContent).toContain("Nothing was posted");
  });

  it("keeps replies under their comment, not in the list, and loads more replies", async () => {
    load(fb(), [comment("top", { replies: [comment("rep", { authorName: "Replier" })], repliesCursor: "more" })]);
    fb().replies.mockResolvedValue({ comments: [comment("rep2", { authorName: "Second" })], nextCursor: null });
    state.params = new URLSearchParams("tab=ans");
    await mount();
    expect(document.querySelector("ul[aria-label='Comments']")!.textContent).not.toContain("Replier");
    expect(btn("Show more replies")).toBeTruthy();
    await click(btn("Show more replies")!);
    expect(fb().replies).toHaveBeenCalledWith("pg1", "p1", "top", "more");
    expect(btn("Show more replies")).toBeUndefined();
  });

  it("offers older posts when the Page has more, and reads a larger window", async () => {
    fb().posts.mockImplementation(async (_o: string, limit: number) => Array.from({ length: limit }, (_, i) => ({ id: `p${i}`, text: "x", createdTime: "2026-12-01" })));
    fb().comments.mockImplementation(async (_o: string, post: string) => ({ comments: [comment(`c-${post}`)], nextCursor: null }));
    await mount();
    await click(btn("Load older posts")!);
    expect(fb().posts).toHaveBeenLastCalledWith("pg1", 24);
  });
});

describe("the redesigned queue", () => {
  it("folds thank-yous into one row with Show and Mark all done", async () => {
    load(fb(), [comment("q"), comment("t1", { text: "Thanks!" }), comment("t2", { text: "Love it" })]);
    await mount();
    const list = () => document.querySelector("ul[aria-label='Comments']")!.textContent;
    expect(list()).not.toContain("Thanks!");
    expect(host.textContent).toContain("2 thank-yous and casual comments");
    await click(btn("Show")!);
    expect(list()).toContain("Thanks!");
  });

  it("says one thank-you in the singular", async () => {
    load(fb(), [comment("q"), comment("t1", { text: "Thanks!" })]);
    await mount();
    expect(host.textContent).toContain("1 thank-you or casual comment");
    expect(host.textContent).not.toContain("1 thank-yous");
  });

  it("Mark all done moves the folded comments to Answered through the api, and Undo puts them back", async () => {
    const { commentsApi } = await import("@/lib/api/comments");
    load(fb(), [comment("q"), comment("t1", { text: "Thanks!" })]);
    await mount();
    await click(btn("Mark all done")!);
    expect(commentsApi.setState).toHaveBeenCalledWith({ channel: "facebook", commentKey: "t1" }, "done");
    expect(chipText("Answered")).toContain("1");
    await click(btn("Undo")!);
    expect(commentsApi.setState).toHaveBeenCalledWith({ channel: "facebook", commentKey: "t1" }, "open");
  });

  it("offers Open a lead only on a buying question and Send to Support only on a complaint", async () => {
    load(fb(), [comment("b", { text: "Do you have this in blue?" }), comment("c", { text: "My order is late and I am unhappy?" })]);
    await mount();
    await go("facebook:b");
    expect(btn("Open a lead")).toBeTruthy();
    expect(btn("Send to Support")).toBeUndefined();
    await go("facebook:c");
    expect(btn("Send to Support")).toBeTruthy();
    expect(btn("Open a lead")).toBeUndefined();
  });

  it("searches the list", async () => {
    load(fb(), [comment("a", { text: "Is it vegan?" }), comment("b", { text: "Where is the shop?" })]);
    await mount();
    const box = document.querySelector("input[type=search]") as HTMLInputElement;
    await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!; set.call(box, "vegan"); box.dispatchEvent(new Event("input", { bubbles: true })); });
    const list = document.querySelector("ul[aria-label='Comments']")!.textContent;
    expect(list).toContain("vegan");
    expect(list).not.toContain("Where is the shop");
  });
});

const SAVED = { id: "s1", title: "Where we deliver", body: "Yes {first name}, we deliver.", usageCount: 0, similarMode: "ask", status: "active" };

describe("review round 1: the page", () => {
  it("Undo is offered only while the reply can still be taken back: once posted the notice says Reply sent and has no Undo", async () => {
    fb().reply.mockResolvedValue({ id: "r" });
    await mount();
    await type("Thanks");
    await click(btn("Send")!);
    expect(host.textContent).toContain("Reply sent.");
    expect(btn("Undo")).toBeUndefined();
  });

  it("leaving the page posts a reply that is still waiting, it never drops it", async () => {
    undoWindow.ms = 60_000;
    fb().reply.mockResolvedValue({ id: "r" });
    await mount();
    await type("Thanks");
    await act(async () => { btn("Send")!.click(); });
    expect(fb().reply).not.toHaveBeenCalled();
    await act(async () => { root.unmount(); });
    expect(fb().reply).toHaveBeenCalledWith("pg1", "p1", "c1", "Thanks");
    root = createRoot(host);
  });

  it("shows the replies under a comment, with Hide for a moderator, and a link to a reply opens its comment with that reply marked", async () => {
    load(fb(), [comment("top", { replies: [comment("rep", { authorName: "Replier" })] })]);
    fb().hide.mockResolvedValue({ hidden: true });
    state.params = new URLSearchParams("tab=ans&item=facebook:rep");
    await mount();
    expect(detail()).toBe("Comment from Author top");
    expect(document.querySelector("[data-slot=comment-reply][aria-current]")!.textContent).toContain("Replier");
    await click(btn("Hide reply")!);
    expect(fb().hide).toHaveBeenCalledWith("pg1", "p1", "rep", true);
  });

  it("a member who cannot moderate sees the replies but no Hide or Delete on them, and the owner/admin line once", async () => {
    state.role = "editor";
    load(fb(), [comment("top", { replies: [comment("rep", { authorName: "Replier" })], isHidden: true })]);
    state.params = new URLSearchParams("tab=hid");
    await mount();
    expect(btn("Hide reply")).toBeUndefined();
    expect((host.textContent!.match(/Only an owner or admin can hide or delete comments/g) ?? []).length).toBe(1);
  });

  it("a comment that has an answer already (the api says answered) has no reply box", async () => {
    vi.mocked(commentsApi.states).mockResolvedValueOnce({ states: [{ channel: "facebook", commentKey: "c1", state: "answered" }] });
    state.params = new URLSearchParams("tab=ans");
    await mount();
    expect(detail()).toBe("Comment from Author c1");
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("the thank-you row and Load older posts are both there when both apply", async () => {
    fb().posts.mockImplementation(async (_o: string, limit: number) => Array.from({ length: limit }, (_, i) => ({ id: `p${i}`, text: "x", createdTime: "2026-12-01" })));
    fb().comments.mockImplementation(async (_o: string, post: string) => ({ comments: [comment(`q-${post}`), comment(`t-${post}`, { text: "Thanks!" })], nextCursor: null }));
    await mount();
    expect(host.textContent).toContain("thank-yous and casual comments");
    expect(btn("Load older posts")).toBeTruthy();
  });

  it("counts a saved reply once: a person using it by hand is counted when the reply is posted, not before", async () => {
    vi.mocked(savedRepliesApi.list).mockResolvedValue({ replies: [SAVED], truncated: false } as never);
    fb().reply.mockResolvedValue({ id: "r" });
    await mount();
    await click(btn("Saved replies ▾")!);
    expect(savedRepliesApi.markUsed).not.toHaveBeenCalled();
    await click([...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Where we deliver"))!);
    await click(btn("Send")!);
    expect(fb().reply).toHaveBeenCalledWith("pg1", "p1", "c1", "Yes Author, we deliver.");
    expect(savedRepliesApi.markUsed).toHaveBeenCalledTimes(1);
    expect(savedRepliesApi.markUsed).toHaveBeenCalledWith("s1");
  });

  describe("replies ready to send", () => {
    const READY = { id: "r1", channel: "facebook", commentKey: "c1", replyText: "Yes, we deliver.", checkedAt: "2026-12-17T10:00:00Z" };
    beforeEach(() => {
      vi.mocked(savedRepliesApi.list).mockResolvedValue({ replies: [SAVED], truncated: false } as never);
      vi.mocked(commentsApi.ready).mockResolvedValue({ replies: [READY] } as never);
    });
    it("an owner is offered them, a member who cannot moderate Facebook and Instagram is not", async () => {
      await mount();
      expect(host.textContent).toContain("1 reply ready to send");
      act(() => root.unmount()); root = createRoot(host); qc.clear();
      state.role = "editor";
      await mount();
      expect(host.textContent).not.toContain("ready to send");
    });
    it("an edit the app would refuse is not sent", async () => {
      await mount();
      const box = document.querySelector("textarea[aria-label^='Reply to']") as HTMLTextAreaElement;
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, ""); box.dispatchEvent(new Event("input", { bubbles: true })); });
      expect(host.textContent).toContain("Write a reply first.");
      expect(btn("Send")!.disabled).toBe(true);
    });
    it("sends the ticked reply as it was edited, then tells the api", async () => {
      fb().reply.mockResolvedValue({ id: "r" });
      vi.mocked(commentsApi.resolveReady).mockResolvedValue({ changed: 1 });
      await mount();
      await click(btn("Send 1 reply")!);
      expect(fb().reply).toHaveBeenCalledWith("pg1", "p1", "c1", "Yes, we deliver.");
      expect(commentsApi.resolveReady).toHaveBeenCalledWith(["r1"], "sent");
    });
    it("a LinkedIn reply goes out as the company page, the default author, not the person", async () => {
      state.channels = ["linkedin"];
      li.identity = { scopes: ["w_organization_social"], pages: [{ id: "p77", name: "Co" }], personalPostingAllowed: true, person: { name: "Me" } };
      li.interactions.mockResolvedValue({ rows: [{ id: "i1", kind: "comment", status: "needs_reply", text: "Do you deliver?", occurredAt: "2026-12-01T10:00:00Z", parentPostUrn: "urn:post", interactionUrn: "urn:c1", actorProfile: { displayName: "Neha" } }] });
      li.createComment.mockResolvedValue({});
      vi.mocked(commentsApi.ready).mockResolvedValue({ replies: [{ ...READY, channel: "linkedin", commentKey: "urn:c1" }] } as never);
      await mount();
      await click(btn("Send 1 reply")!);
      expect(li.createComment).toHaveBeenCalledWith("urn:post", { author: { type: "org", pageId: "p77" }, text: "Yes, we deliver.", parentCommentUrn: "urn:c1" });
    });
  });

  it("Undo after Done is sent after the Done write has finished, never beside it", async () => {
    let finish!: (v: unknown) => void;
    vi.mocked(commentsApi.setState).mockReset();
    vi.mocked(commentsApi.setState).mockImplementationOnce(() => new Promise((r) => { finish = r; }) as never).mockResolvedValue({} as never);
    await mount();
    await click(btn("Done")!);
    await click(btn("Undo")!);
    expect(vi.mocked(commentsApi.setState).mock.calls.map((c) => c[1])).toEqual(["done"]);
    await act(async () => { finish({}); });
    await settle();
    expect(vi.mocked(commentsApi.setState).mock.calls.map((c) => c[1])).toEqual(["done", "open"]);
  });

  it("sends the loaded comments to the similar-comment check when a saved reply asks for it, and not otherwise", async () => {
    await mount();
    expect(commentsApi.check).not.toHaveBeenCalled();
    act(() => root.unmount()); root = createRoot(host); qc.clear();
    vi.mocked(savedRepliesApi.list).mockResolvedValue({ replies: [SAVED], truncated: false } as never);
    await mount();
    expect(commentsApi.check).toHaveBeenCalledTimes(1);
    expect(vi.mocked(commentsApi.check).mock.calls[0]![0]).toEqual([expect.objectContaining({ channel: "facebook", commentKey: "c1" })]);
  });
});

describe("an expired login (409 NEEDS_REAUTH)", () => {
  const reauth = () => new ApiError("NEEDS_REAUTH", "reconnect", 409);
  it("says the login expired and links to reconnect, with no retry", async () => {
    fb().owners.mockRejectedValue(reauth());
    await mount();
    const text = host.textContent ?? "";
    expect(text).toContain("Your Facebook login has expired");
    expect(text).not.toContain("Couldn't load Facebook comments");
    expect(btn("Try again")).toBeUndefined();
    const link = host.querySelector('a[href*="/dashboard/integrations"]') as HTMLAnchorElement;
    expect(link.textContent).toBe("Reconnect Facebook");
    expect(decodeURIComponent(link.getAttribute("href")!)).toContain("returnTo=/dashboard/content/comments");
    expect(decodeURIComponent(link.getAttribute("href")!)).toContain("returnFor=facebook_pages");
  });
  it("any other failure keeps the retry", async () => {
    fb().owners.mockRejectedValue(new ApiError("META_UNAVAILABLE", "down", 502));
    await mount();
    expect(host.textContent).toContain("Couldn't load Facebook comments");
    expect(btn("Try again")).toBeDefined();
    expect(host.textContent).not.toContain("login has expired");
  });
  it("one dead login does not hide another channel's comments", async () => {
    state.channels = ["facebook", "instagram"];
    fb().owners.mockRejectedValue(reauth());
    await mount();
    expect(host.textContent).toContain("Your Facebook login has expired");
    expect(host.textContent).toContain("Author i1");
    expect(host.textContent).not.toContain("Instagram login has expired");
  });
});

describe("review round 2", () => {
  it("closing the tab asks first while a reply waits its Undo window, and not otherwise", async () => {
    undoWindow.ms = 60_000;
    fb().reply.mockResolvedValue({ id: "r" });
    await mount();
    const idle = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(idle);
    expect(idle.defaultPrevented).toBe(false);
    await type("Thanks");
    await act(async () => { btn("Send")!.click(); });
    const waiting = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(waiting);
    expect(waiting.defaultPrevented).toBe(true);
    await act(async () => { root.unmount(); });
    root = createRoot(host);
  });

  it("a viewer reads the comment but gets no Done, Send, Open a lead or Send to Support", async () => {
    state.role = "viewer";
    load(fb(), [comment("c1", { text: "How much is it?" })]);
    await mount();
    expect(detail()).toBe("Comment from Author c1");
    for (const label of ["Done", "Send", "Open a lead", "Send to Support", "Draft with Peakhour"]) expect(btn(label)).toBeUndefined();
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("a single Done keeps the comment on screen where it was, like a send", async () => {
    load(fb(), [comment("c1"), comment("c2")]);
    await mount();
    await click(btn("Done")!);
    expect(detail()).toBe("Comment from Author c1");
  });

  it("an answered comment stays answered while the status is read again", async () => {
    vi.mocked(commentsApi.states).mockResolvedValueOnce({ states: [{ channel: "facebook", commentKey: "c1", state: "answered" }] });
    await mount();
    expect(chipText("Needs a reply")).toContain("0");
    const next = deferred();
    vi.mocked(commentsApi.states).mockReturnValue(next.promise as never);
    await act(async () => { void qc.invalidateQueries({ queryKey: ["comment-states"] }); });
    await settle();
    expect(chipText("Needs a reply")).toContain("0");
    await act(async () => { next.resolve({ states: [{ channel: "facebook", commentKey: "c1", state: "answered" }] }); });
  });

  it("a ? count appears only when a source in the chosen app failed", async () => {
    state.channels = ["facebook", "instagram"];
    ig().owners.mockRejectedValue(new Error("down"));
    state.params = new URLSearchParams("channel=facebook");
    await mount();
    expect(chipText("Needs a reply")).not.toContain("?");
  });

  it("a comment that has a status or a hand-off is not checked again; one with an empty status row is", async () => {
    vi.mocked(savedRepliesApi.list).mockResolvedValue({ replies: [SAVED], truncated: false } as never);
    vi.mocked(commentsApi.states).mockResolvedValue({ states: [{ channel: "facebook", commentKey: "c1" }] } as never);
    await mount();
    expect(commentsApi.check).toHaveBeenCalledTimes(1);
  });
});
