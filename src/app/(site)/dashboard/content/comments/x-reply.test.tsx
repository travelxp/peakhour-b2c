// @vitest-environment jsdom
/** Content > Comments sends X replies: a priced post on X, with one key per send, held for the Undo window like every reply. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({ role: "owner", params: new URLSearchParams(), mentions: [] as unknown[] }));
const x = vi.hoisted(() => ({ listMentions: vi.fn(), publish: vi.fn() }));
vi.mock("@/lib/api/x", () => ({ xApi: x }));
vi.mock("@/lib/api/meta-engagement", () => ({ engagementFor: () => ({ owners: vi.fn().mockResolvedValue([]), posts: vi.fn().mockResolvedValue([]), comments: vi.fn(), replies: vi.fn(), reply: vi.fn(), hide: vi.fn(), remove: vi.fn() }) }));
vi.mock("@/lib/api/linkedin-content", () => ({ linkedInContentApi: { interactions: vi.fn(), createComment: vi.fn() } }));
vi.mock("@/lib/api/comments", () => ({ commentsApi: { states: vi.fn().mockResolvedValue({ states: [] }), setState: vi.fn().mockResolvedValue({}), handoff: vi.fn(), draft: vi.fn(), check: vi.fn().mockResolvedValue({ outcomes: [], peaks: 0, checked: 0 }), ready: vi.fn().mockResolvedValue({ replies: [] }), resolveReady: vi.fn() } }));
vi.mock("@/lib/api/saved-replies", () => ({ savedRepliesApi: { list: vi.fn().mockResolvedValue({ replies: [], truncated: false }), create: vi.fn(), update: vi.fn(), markUsed: vi.fn() } }));
vi.mock("@/hooks/use-home-summary", () => ({ useHomeSummary: () => ({ data: { channels: [{ key: "x", health: "ok" }] }, isError: false }) }));
vi.mock("@/lib/content-console", () => ({ contentChannelKey: (k: string) => k, consolePriceOf: () => 4 }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => ({}) }));
vi.mock("../linkedin/_components/composer-identity", () => ({ useLinkedInIdentity: () => ({ data: null }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [{ _id: "o1", role: state.role }] }) }));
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
});
