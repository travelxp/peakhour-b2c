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
vi.mock("@/lib/api/linkedin-content", () => ({ linkedInContentApi: {} }));
vi.mock("@/lib/api/x", () => ({ xApi: {} }));
vi.mock("@/hooks/use-home-summary", () => ({ useHomeSummary: () => ({ data: { channels: state.channels.map((key) => ({ key, health: "ok" })) }, isError: false }) }));
vi.mock("@/lib/content-console", () => ({ contentChannelKey: (k: string) => k, consolePriceOf: () => 0 }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => null }));
vi.mock("../linkedin/_components/composer-identity", () => ({ useLinkedInIdentity: () => ({ data: null }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [{ _id: "o1", role: state.role }] }) }));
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

const comment = (id: string, over: Record<string, unknown> = {}) => ({ id, text: `Text ${id}`, createdTime: "2026-12-01T10:00:00Z", authorName: `Author ${id}`, isHidden: false, likeCount: 0, canHide: true, canRemove: true, replies: [], repliesCursor: null, ...over });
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
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const click = async (b: HTMLElement) => { await act(async () => { b.click(); }); await settle(); };
const detail = () => document.querySelector("section[aria-label^='Comment from']")?.getAttribute("aria-label");

describe("moderating a Facebook comment from the Comments queue", () => {
  it("shows Hide, Delete and the permission they use", async () => {
    await mount();
    expect(btn("Hide comment")).toBeTruthy();
    expect(btn("Delete comment")).toBeTruthy();
    expect(host.textContent).toContain("pages_manage_engagement");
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
    expect(host.textContent).toContain("No comments waiting");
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
  beforeEach(() => { load(fb(), [comment("a", { createdTime: "2026-12-02T10:00:00Z" }), comment("b", { createdTime: "2026-12-01T10:00:00Z" })]); });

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
  it("names its own permission and hides through the Instagram routes", async () => {
    ig().hide.mockResolvedValue({ hidden: true });
    await mount();
    expect(host.textContent).toContain("instagram_manage_comments");
    expect(host.textContent).not.toContain("pages_manage_engagement");
    await click(btn("Hide comment")!);
    expect(ig().hide).toHaveBeenCalledWith("pg1", "p1", "i1", true);
    expect(fb().hide).not.toHaveBeenCalled();
  });
});

describe("Instagram reply wording", () => {
  const type = async () => {
    const textarea = document.querySelector("textarea")!;
    await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!; set.call(textarea, "Thanks"); textarea.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  beforeEach(() => { state.channels = ["instagram"]; });

  it("says Reply as @username, never Page, when the username is known", async () => {
    load(ig(), [comment("i1")], [{ id: "pg1", label: "@tablestory" }]);
    ig().reply.mockResolvedValue({ id: "r" });
    await mount();
    expect(btn("Reply as Page")).toBeUndefined();
    await type();
    await click(btn("Reply as @tablestory")!);
    expect(document.body.textContent).toContain("On Instagram, as @tablestory");
    expect(document.body.textContent).not.toContain("Page");
    await click(btn("Send reply")!);
    expect(host.textContent).toContain("Reply sent as @tablestory.");
  });

  it("says Reply on Instagram when no username is known", async () => {
    load(ig(), [comment("i1")], [{ id: "pg1", label: "Table Story" }]);
    ig().reply.mockResolvedValue({ id: "r" });
    await mount();
    expect(btn("Reply as Page")).toBeUndefined();
    await type();
    await click(btn("Reply on Instagram")!);
    await click(btn("Send reply")!);
    expect(host.textContent).toContain("Reply sent on Instagram.");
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

  it("a reply updates the row in place and does not reload the channel", async () => {
    fb().reply.mockResolvedValue({ id: "r" });
    await mount();
    const textarea = document.querySelector("textarea")!;
    await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!; set.call(textarea, "Thanks"); textarea.dispatchEvent(new Event("input", { bubbles: true })); });
    await click(btn("Reply as Page")!);
    await click(btn("Send reply")!);
    expect(fb().reply).toHaveBeenCalled();
    expect(host.textContent).toContain("Reply sent");
    expect(fb().comments).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("Answered");
  });

  it("shows replies as rows with Hide and Delete, and loads more replies", async () => {
    load(fb(), [comment("top", { replies: [comment("rep", { authorName: "Replier" })], repliesCursor: "more" })]);
    fb().replies.mockResolvedValue({ comments: [comment("rep2", { authorName: "Second" })], nextCursor: null });
    fb().hide.mockResolvedValue({ hidden: true });
    await mount();
    const list = () => document.querySelector("ul[aria-label='Comments']")!.textContent;
    expect(list()).toContain("Replier");
    expect(btn("Show more replies")).toBeTruthy();
    await click(btn("Show more replies")!);
    expect(fb().replies).toHaveBeenCalledWith("pg1", "p1", "top", "more");
    expect(list()).toContain("Second");
    expect(btn("Show more replies")).toBeUndefined();
    await go("facebook:rep");
    expect(btn("Reply as Page")).toBeUndefined();
    await click(btn("Hide comment")!);
    expect(fb().hide).toHaveBeenCalledWith("pg1", "p1", "rep", true);
  });

  it("offers older posts when the Page has more, and reads a larger window", async () => {
    fb().posts.mockImplementation(async (_o: string, limit: number) => Array.from({ length: limit }, (_, i) => ({ id: `p${i}`, text: "x", createdTime: "2026-12-01" })));
    fb().comments.mockImplementation(async (_o: string, post: string) => ({ comments: [comment(`c-${post}`)], nextCursor: null }));
    await mount();
    await click(btn("Load older posts")!);
    expect(fb().posts).toHaveBeenLastCalledWith("pg1", 24);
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
