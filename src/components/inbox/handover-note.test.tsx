// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createComposerStore } from "@/lib/wa-inbox-reply";

/** INBOX: the assistant's note of what the shopper needs, in the real pane, for every kind of chat. Only the api, the router and the signed-in business are replaced. */

const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/dashboard/inbox" }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: vi.fn(async () => ({})), patch: vi.fn(async () => ({})), put: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { _id: "u1" }, org: { _id: "o1" }, orgs: [], business: { _id: "b1", name: "Shop" } }) }));

const { ConversationsPane } = await import("./conversations-pane");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOTE = "Wants a refund for order 1042, the dress arrived torn.";
const WORDS = "मुझे रिफंड चाहिए";
const at = "2026-12-15T10:00:00.000Z";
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

async function open(thread: Record<string, unknown>) {
  const id = String(thread.threadId);
  h.get.mockImplementation((path: string) => (String(path).endsWith(encodeURIComponent(id)) ? Promise.resolve({ conversation: thread, thread, ...thread }) : new Promise(() => {})));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<QueryClientProvider client={client}><ConversationsPane role="owner" selected={id} onSelect={() => {}} composerStore={createComposerStore()} /></QueryClientProvider>));
  // until the chat is drawn, however busy the machine is
  for (let i = 0; i < 400 && !host.textContent?.includes(WORDS); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
}
/** The one line above the reply box, when it says what the shopper needs. */
const line = () => host.querySelector('[data-testid="reply-line-who"]')?.textContent?.match(/Needs: (.*?)(Hand back)?$/)?.[1] ?? null;

const messages = [{ role: "user", content: WORDS, timestamp: at }];
const wa = (over: object = {}) => ({ threadId: "whatsapp:111:919800000000", channel: "whatsapp", contactName: "Asha", status: "escalated", escalatedAt: at, escalatedBy: null, messages, handOverNote: { text: NOTE, at }, ...over });
const web = (over: object = {}) => ({ threadId: "storefront:abc", channel: "storefront", contactName: "Website visitor", status: "escalated", readOnly: false, messages, handOverNote: { text: NOTE, at }, ...over });

describe("what the shopper needs, above the reply box", () => {
  it.each([
    ["a WhatsApp chat", wa()],
    ["an Instagram chat", wa({ threadId: "instagram:111:222", channel: "instagram" })],
    ["a website chat", web()],
  ])("is shown on %s", async (_n, t) => {
    await open(t);
    expect(host.textContent).toContain(WORDS); // the chat itself is open
    expect(line()).toBe(NOTE);
  });
  it("says 'a reply' when the assistant left no note", async () => {
    await open(wa({ handOverNote: null }));
    expect(line()).toBe("a reply");
  });
  it.each([
    ["the assistant has the chat again", wa({ status: "active" })],
    ["the website chat is back with the assistant", web({ status: "active", readOnly: true })],
  ])("is not shown when %s", async (_n, t) => {
    await open(t);
    expect(host.textContent).toContain(WORDS);
    expect(line()).toBeNull();
  });
});
