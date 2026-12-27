// @vitest-environment jsdom
/** Content > Comments sends X replies: a priced post on X, with one key per send, held for the Undo window like every reply. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({ role: "owner", params: new URLSearchParams(), mentions: [] as unknown[] }));
const x = vi.hoisted(() => ({ listMentions: vi.fn(), publish: vi.fn(), markMentionRead: vi.fn() }));
vi.mock("@/lib/api/x", () => ({ xApi: x }));
vi.mock("@/lib/api/meta-engagement", () => ({ engagementFor: () => ({ owners: vi.fn().mockResolvedValue([]), posts: vi.fn().mockResolvedValue([]), comments: vi.fn(), replies: vi.fn(), reply: vi.fn(), hide: vi.fn(), remove: vi.fn() }) }));
vi.mock("@/lib/api/linkedin-content", () => ({ linkedInContentApi: { interactions: vi.fn(), createComment: vi.fn() } }));
vi.mock("@/lib/api/comments", () => ({ commentsApi: { states: vi.fn().mockResolvedValue({ states: [] }), setState: vi.fn().mockResolvedValue({}), handoff: vi.fn(), draft: vi.fn(), check: vi.fn().mockResolvedValue({ outcomes: [], peaks: 0, checked: 0 }), ready: vi.fn().mockResolvedValue({ replies: [] }), resolveReady: vi.fn() } }));
vi.mock("@/lib/api/saved-replies", () => ({ savedRepliesApi: { list: vi.fn().mockResolvedValue({ replies: [], truncated: false }), create: vi.fn(), update: vi.fn(), markUsed: vi.fn() } }));
vi.mock("@/hooks/use-home-summary", () => ({ useHomeSummary: () => ({ data: { channels: [{ key: "x", health: "ok" }] }, isError: false }) }));
vi.mock("@/lib/content-console", () => ({ contentChannelKey: (k: string) => k, consolePriceOf: () => 4 }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => ({}) }));
vi.mock("../linkedin/_components/composer-identity", () => ({ useLinkedInIdentity: () => ({ data: null }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [{ _id: "o1", role: state.role }] }), useOptionalAuth: () => ({ org: { _id: "o1" }, orgs: [{ _id: "o1", role: state.role }] }) }));
vi.mock("@/hooks/use-control-plane", () => ({ CONTROL_PLANE_MEMBERS_KEY: "/v1/auth/team/members", useOrgMembers: () => ({ data: [{ userId: "u1", email: "m@t.in", name: "Meera Nair", role: "member", lastLoginAt: null, isOwner: false, areas: ["content"] }], isError: false, refetch: vi.fn() }) }));
vi.mock("@/components/console/channel-logo", () => ({ ChannelLogo: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => state.params, usePathname: () => "/dashboard/content/comments", useRouter: () => ({ replace: vi.fn() }) }));

import ContentCommentsPage from "./page";
import { undoWindow } from "@/lib/comment-view";

const mention = (over: Record<string, unknown> = {}) => ({ id: "m1", externalId: "tw-99", author: { id: "a", handle: "ana", name: "Ana" }, text: "Do you ship to Pune?", mentionedAt: "2026-12-01T10:00:00Z", readAt: null, sentiment: null, ...over });

let host: HTMLDivElement;
let root: Root;
let qc: QueryClient;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  undoWindow.ms = 0;
  state.role = "owner";
  state.params = new URLSearchParams("channel=x");
  x.listMentions.mockReset().mockResolvedValue({ mentions: [mention()] });
  x.publish.mockReset().mockResolvedValue({ id: "t1", text: "ok" });
  x.markMentionRead.mockReset().mockResolvedValue({ id: "m1", readAt: "2026-12-01T11:00:00Z" });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
async function mount() { await act(async () => { root.render(<QueryClientProvider client={qc}><ContentCommentsPage /></QueryClientProvider>); }); await settle(); }
const btn = (re: RegExp) => [...document.querySelectorAll("button")].find((b) => re.test(b.textContent ?? "")) as HTMLButtonElement | undefined;
const type = async (value: string) => {
  const textarea = document.querySelector("textarea")!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(textarea, value); textarea.dispatchEvent(new Event("input", { bubbles: true })); });
};

describe("replying to an X mention in Comments", () => {
  it("shows a reply box with the price on Send, and sends it as a reply to that post with a key of its own", async () => {
    await mount();
    expect(document.body.textContent).not.toContain("sent from the X page");
    expect(document.querySelector("textarea")).not.toBeNull();
    expect(btn(/^Send/)?.textContent).toMatch(/4/);
    await type("Yes, we ship to Pune.");
    await act(async () => { btn(/^Send/)!.click(); });
    await settle();
    expect(x.publish).toHaveBeenCalledTimes(1);
    const [body, key] = x.publish.mock.calls[0]!;
    expect(body).toEqual({ text: "Yes, we ship to Pune.", replyToTweetId: "tw-99" });
    expect(key["Idempotency-Key"]).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
  });

  it("holds Send for a reply X would refuse for length, and a viewer gets no reply box", async () => {
    await mount();
    await type("x".repeat(281));
    expect(document.body.textContent).toContain("up to 280 characters");
    expect(btn(/^Send/)!.disabled).toBe(true);
  });

  it("a viewer can read the mention and has no reply box", async () => {
    state.role = "viewer";
    await mount();
    expect(document.querySelector("textarea")).toBeNull();
    expect(x.publish).not.toHaveBeenCalled();
  });

  it("opening a mention marks nothing read: it stays in Needs a reply after a refetch", async () => {
    await mount();
    expect(x.markMentionRead).not.toHaveBeenCalled();
    await act(async () => { await qc.refetchQueries({ queryKey: ["content-comments", "x"] }); });
    await settle();
    expect(x.markMentionRead).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Do you ship to Pune?");
    expect(document.body.textContent).toMatch(/Needs a reply\s*1/);
  });

  it("a sent reply marks the mention read, once", async () => {
    await mount();
    await type("Yes.");
    await act(async () => { btn(/^Send/)!.click(); });
    await settle();
    expect(x.markMentionRead).toHaveBeenCalledTimes(1);
    expect(x.markMentionRead).toHaveBeenCalledWith("m1");
  });

  it("Done marks it read only once its Undo window has passed; Undo before that keeps it unread", async () => {
    undoWindow.ms = 60;
    await mount();
    await act(async () => { btn(/^Done/)!.click(); });
    await act(async () => { btn(/^Undo/)!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    expect(x.markMentionRead).not.toHaveBeenCalled();
    await act(async () => { btn(/^Done/)!.click(); });
    expect(x.markMentionRead).not.toHaveBeenCalled();
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    expect(x.markMentionRead).toHaveBeenCalledTimes(1);
    expect(x.markMentionRead).toHaveBeenCalledWith("m1");
  });

  it("Mark all done on the thank-yous marks them read after the window, and not the one that was only opened", async () => {
    undoWindow.ms = 30;
    x.listMentions.mockResolvedValue({ mentions: [mention(), mention({ id: "m2", externalId: "tw-2", text: "Thanks!" })] });
    await mount();
    await act(async () => { btn(/Mark all done/)!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 90)); });
    expect(x.markMentionRead.mock.calls.map((c) => c[0])).toEqual(["m2"]);
  });

  it("a viewer never marks anything read", async () => {
    state.role = "viewer";
    await mount();
    await act(async () => { await qc.refetchQueries({ queryKey: ["content-comments", "x"] }); });
    expect(x.markMentionRead).not.toHaveBeenCalled();
  });

  it("an already read mention is not marked again", async () => {
    x.listMentions.mockResolvedValue({ mentions: [mention({ readAt: "2026-12-01T10:30:00Z" })] });
    await mount();
    expect(x.markMentionRead).not.toHaveBeenCalled();
  });

  it("a retry of the same reply after a failure reuses its Idempotency-Key; other words get their own", async () => {
    x.publish.mockRejectedValueOnce(new Error("lost")).mockRejectedValueOnce(new Error("lost")).mockResolvedValue({ id: "t1", text: "ok" });
    await mount();
    await type("Yes, we ship.");
    await act(async () => { btn(/^Send/)!.click(); });
    await settle();
    await type("Yes, we ship.");
    await act(async () => { btn(/^Send/)!.click(); });
    await settle();
    await type("Yes, we do ship.");
    await act(async () => { btn(/^Send/)!.click(); });
    await settle();
    const keys = x.publish.mock.calls.map((c) => c[1]["Idempotency-Key"]);
    expect(keys).toHaveLength(3);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("the key is dropped when Done or Undo ends the reply: the same words later are a fresh action", async () => {
    undoWindow.ms = 40;
    x.publish.mockRejectedValueOnce(new Error("lost")).mockResolvedValue({ id: "t1", text: "ok" });
    await mount();
    await type("Yes, we ship.");
    await act(async () => { btn(/^Send/)!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    expect(x.publish).toHaveBeenCalledTimes(1);
    await act(async () => { btn(/^Done/)!.click(); });
    await act(async () => { btn(/^Undo/)!.click(); });
    await type("Yes, we ship.");
    await act(async () => { btn(/^Send/)!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    const keys = x.publish.mock.calls.map((c) => c[1]["Idempotency-Key"]);
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
  });

  const pagedMentions = () => x.listMentions.mockImplementation(async (q: { filter: string; cursor?: string }) => {
    if (q.filter === "unread") return q.cursor === "u1" ? { mentions: [mention({ id: "u2", externalId: "tw-u2", text: "Second unread?" })], nextCursor: "u2" } : q.cursor === "u2" ? { mentions: [mention({ id: "u3", externalId: "tw-u3", text: "Third unread?" })], nextCursor: null } : { mentions: [mention()], nextCursor: "u1" };
    return q.cursor ? { mentions: [], nextCursor: null } : { mentions: [mention()], nextCursor: null };
  });

  it("the cursors live in the query data: a remount inside the stale time keeps Load more", async () => {
    pagedMentions();
    await mount();
    expect(btn(/Load more X mentions/)).toBeDefined();
    await act(async () => { root.unmount(); });
    root = createRoot(host);
    x.listMentions.mockClear();
    await mount();
    expect(x.listMentions).not.toHaveBeenCalled();
    expect(btn(/Load more X mentions/)).toBeDefined();
  });

  it("a refetch after two Load mores keeps the older rows and the further cursor", async () => {
    pagedMentions();
    await mount();
    await act(async () => { btn(/Load more X mentions/)!.click(); });
    await settle();
    await act(async () => { btn(/Load more X mentions/)!.click(); });
    await settle();
    expect(document.body.textContent).toContain("Third unread?");
    expect(btn(/Load more X mentions/)).toBeUndefined();
    await act(async () => { await qc.refetchQueries({ queryKey: ["content-comments", "x"] }); });
    await settle();
    expect(document.body.textContent).toContain("Second unread?");
    expect(document.body.textContent).toContain("Third unread?");
    // the cursors paged in are further on than the fresh first page's, so no already loaded page is offered again
    expect(btn(/Load more X mentions/)).toBeUndefined();
  });

  it("loads the unread mentions first and pages both lists, so no mention is out of reach", async () => {
    x.listMentions.mockImplementation(async (q: { filter: string; cursor?: string }) => {
      if (q.filter === "unread") return q.cursor ? { mentions: [mention({ id: "u2", externalId: "tw-u2", text: "Another unread?" })], nextCursor: null } : { mentions: [mention()], nextCursor: "cu" };
      return q.cursor ? { mentions: [mention({ id: "a2", externalId: "tw-a2", text: "An older one?", readAt: "2026-11-01T00:00:00Z" })], nextCursor: null } : { mentions: [mention(), mention({ id: "a1", externalId: "tw-a1", text: "Read one?", readAt: "2026-11-02T00:00:00Z" })], nextCursor: "ca" };
    });
    await mount();
    expect(x.listMentions.mock.calls.map((c) => c[0].filter).sort()).toEqual(["all", "unread"]);
    expect(btn(/Load more X mentions/)).toBeDefined();
    await act(async () => { btn(/Load more X mentions/)!.click(); });
    await settle();
    expect(x.listMentions).toHaveBeenCalledWith(expect.objectContaining({ filter: "unread", cursor: "cu" }));
    expect(x.listMentions).toHaveBeenCalledWith(expect.objectContaining({ filter: "all", cursor: "ca" }));
    expect(document.body.textContent).toContain("Another unread?");
    expect(btn(/Load more X mentions/)).toBeUndefined();
  });
});
