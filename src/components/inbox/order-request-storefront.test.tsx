// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createComposerStore } from "@/lib/wa-inbox-reply";
import { channelLine, readOrderRequest, visibleButtons } from "@/lib/order-request";

/** OR-X step 3: the order-request card on a website chat, in the real pane. Only the api, the router and the signed-in business are replaced. */

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/dashboard/inbox" }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: h.post, patch: vi.fn(async () => ({})), put: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { _id: "u1" }, org: { _id: "o1" }, orgs: [], business: { _id: "b1", name: "Shop" } }) }));

const { ConversationsPane } = await import("./conversations-pane");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WORDS = "I want to change my address";
const at = "2026-12-16T10:00:00.000Z";
const ID = "a1b2c3d4e5f6a1b2c3d4e5f6";
const TID = "storefront:64b000000000000000000001:tab1";
let root: Root | null = null;
let host: HTMLElement;
beforeEach(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const req = (over: object = {}) => ({
  id: ID, kind: "address", state: "waiting", title: "Wants a new delivery address", detail: null, askedAt: at, why: null, orderLabel: "#1007",
  approveLabel: "Allow once", confirm: "Changes the delivery address on order #1007.", can: { approve: true, always: true, decline: true },
  channel: "storefront", canAlways: false, ...over,
});
const sf = (over: object = {}) => ({
  threadId: TID, channel: "storefront", contactName: "Visitor", status: "escalated", readOnly: false, messages: [{ role: "user", content: WORDS, timestamp: at }], orderRequest: req(), ...over,
});

async function open(thread: Record<string, unknown>) {
  h.get.mockImplementation((path: string) => (String(path).endsWith(encodeURIComponent(TID)) ? Promise.resolve({ ...thread }) : new Promise(() => {})));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<QueryClientProvider client={client}><ConversationsPane role="owner" selected={TID} onSelect={() => {}} composerStore={createComposerStore()} /></QueryClientProvider>));
  for (let i = 0; i < 400 && !host.textContent?.includes(WORDS); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
}
const card = () => host.querySelector('[data-testid="order-request"]');
const labels = () => [...(card()?.querySelectorAll("button") ?? [])].map((b) => b.textContent);
const btn = (label: string) => [...(card()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const flush = async () => { await act(async () => void (await new Promise((r) => setTimeout(r, 20)))); };

describe("reading channel and canAlways", () => {
  it("absent fields read as an older api: WhatsApp, Always allow offered", () => {
    const r = readOrderRequest({ ...req(), channel: undefined, canAlways: undefined })!;
    expect(r.channel).toBe("whatsapp");
    expect(r.canAlways).toBe(true);
    expect(visibleButtons(r).map((b) => b.label)).toEqual(["Allow once", "Always allow", "Decline"]);
    expect(channelLine(r)).toBeNull();
  });
  it("only an explicit false hides Always allow", () => {
    expect(visibleButtons(readOrderRequest(req())!).map((b) => b.label)).toEqual(["Allow once", "Decline"]);
    expect(visibleButtons(readOrderRequest(req({ canAlways: "no" }))!).map((b) => b.label)).toContain("Always allow");
  });
  it("names the website chat only for a storefront request", () => {
    expect(channelLine(readOrderRequest(req())!)).toBe("Asked in the chat on your website.");
  });
});

describe("the card on a website chat", () => {
  it("is drawn from the storefront thread, with no Always allow, and says where it came from", async () => {
    await open(sf());
    expect(card()).not.toBeNull();
    expect(labels()).toEqual(["Allow", "Decline"]);
    expect(card()!.textContent).toContain("Asked in the chat on your website.");
  });
  it("keeps what the shopper needs in view under the request", async () => {
    await open(sf({ handOverNote: { text: "bulk price for 12 hampers", at } }));
    expect(card()).not.toBeNull();
    expect(host.querySelector('[data-testid="reply-line-needs"]')!.textContent).toContain("Needs: bulk price for 12 hampers");
  });
  it("draws nothing for an older api or a malformed request", async () => {
    await open(sf({ orderRequest: undefined }));
    expect(card()).toBeNull();
    document.body.innerHTML = "";
    await open(sf({ orderRequest: { id: "bad" } }));
    expect(card()).toBeNull();
  });
  it("Decline posts the same decision route with the storefront thread id and re-reads the chat", async () => {
    h.post.mockResolvedValue({ ok: true, message: "Declined. They will see this if the chat is still open.", orderRequest: null });
    await open(sf());
    const gets = h.get.mock.calls.length;
    await act(async () => { btn("Decline")!.click(); });
    await flush();
    expect(h.post).toHaveBeenCalledWith(`/v1/meta/whatsapp/conversations/${encodeURIComponent(TID)}/order-request/${ID}`, { decision: "decline" });
    expect(h.toast.success).toHaveBeenCalledWith("Declined. They will see this if the chat is still open.");
    expect(h.get.mock.calls.length).toBeGreaterThan(gets);
  });
  it("a viewer's thread (no request sent) shows no card", async () => {
    await open(sf({ orderRequest: null }));
    expect(card()).toBeNull();
  });
});
