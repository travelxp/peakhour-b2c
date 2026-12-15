// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createComposerStore } from "@/lib/wa-inbox-reply";
import { readOrderRequest, visibleButtons } from "@/lib/order-request";

/** OR: the order-request card in the real pane, against the contract with fixtures. Only the api, the router and the signed-in business are replaced. */

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/dashboard/inbox" }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: h.post, patch: vi.fn(async () => ({})), put: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { _id: "u1" }, org: { _id: "o1" }, orgs: [], business: { _id: "b1", name: "Shop" } }) }));

const { ConversationsPane } = await import("./conversations-pane");
const { ApiError } = await import("@/lib/api");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WORDS = "I wanna change address";
const at = "2026-12-15T10:00:00.000Z";
const ID = "a1b2c3d4e5f6a1b2c3d4e5f6";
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
  id: ID, kind: "address", state: "waiting", title: "Wants a new delivery address", detail: "12 Hill Road, Pune 411001", askedAt: at, why: null, orderLabel: "#1007",
  approveLabel: "Allow once", confirm: "Changes the delivery address on order #1007.", can: { approve: true, always: true, decline: true }, ...over,
});
const messages = [{ role: "user", content: WORDS, timestamp: at }];
const wa = (over: object = {}) => ({ threadId: "whatsapp:111:919800000000", channel: "whatsapp", contactName: "Asha", status: "active", messages, orderRequest: req(), ...over });

async function open(thread: Record<string, unknown>) {
  const id = String(thread.threadId);
  h.get.mockImplementation((path: string) => (String(path).endsWith(encodeURIComponent(id)) ? Promise.resolve({ conversation: thread, thread, ...thread }) : new Promise(() => {})));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<QueryClientProvider client={client}><ConversationsPane role="owner" selected={id} onSelect={() => {}} composerStore={createComposerStore()} /></QueryClientProvider>));
  for (let i = 0; i < 400 && !host.textContent?.includes(WORDS); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
}
const card = () => host.querySelector('[data-testid="order-request"]');
const btn = (label: string, root: ParentNode = document) => [...root.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const labels = () => [...(card()?.querySelectorAll("button") ?? [])].map((b) => b.textContent);
const click = async (el: HTMLElement) => { await act(async () => { el.click(); }); };
const flush = async () => { await act(async () => void (await new Promise((r) => setTimeout(r, 20)))); };

describe("reading the request", () => {
  it.each([[undefined], [null], ["x"], [{}], [req({ id: "nope" })], [req({ kind: "swap" })], [req({ state: "done" })], [req({ title: "" })], [req({ confirm: undefined })], [req({ orderLabel: 7 })]])("draws nothing for %j", (v) => {
    expect(readOrderRequest(v)).toBeNull();
  });
  it("reads a whole one, and treats a missing permission as no", () => {
    expect(readOrderRequest(req({ can: undefined }))?.can).toEqual({ approve: false, always: false, decline: false });
    expect(readOrderRequest(req({ detail: 5 }))?.detail).toBeNull();
  });
  it("never offers Always allow on a cancel or refund, nor Allow while unknown", () => {
    expect(visibleButtons(readOrderRequest(req({ kind: "cancel", approveLabel: "Cancel order" }))!).map((b) => b.label)).toEqual(["Cancel order", "Decline"]);
    expect(visibleButtons(readOrderRequest(req({ state: "unknown", why: "x" }))!).map((b) => b.label)).toEqual(["Decline"]);
  });
});

describe("the card above the reply box", () => {
  it("draws nothing on an older api, a malformed field, or a website chat", async () => {
    await open(wa({ orderRequest: undefined }));
    expect(card()).toBeNull();
    document.body.innerHTML = "";
    await open(wa({ orderRequest: { id: "bad" } }));
    expect(card()).toBeNull();
  });
  it("is a labelled region with the api's words and the three buttons", async () => {
    await open(wa());
    const c = card()!;
    expect(c.tagName).toBe("SECTION");
    expect(c.getAttribute("aria-label")).toBe("Order request for #1007");
    expect(c.textContent).toContain("Waiting on you");
    expect(c.textContent).toContain("Wants a new delivery address");
    expect(c.textContent).toContain("12 Hill Road, Pune 411001");
    expect(labels()).toEqual(["Allow once", "Always allow", "Decline"]);
  });
  it.each([
    ["a cancel", { kind: "cancel", approveLabel: "Cancel order", title: "Wants to cancel", detail: null, can: { approve: true, always: false, decline: true } }, ["Cancel order", "Decline"]],
    ["a refund", { kind: "refund", approveLabel: "Refund ₹1,500.00", title: "Wants a refund", detail: "₹1,500.00", can: { approve: true, always: false, decline: true } }, ["Refund ₹1,500.00", "Decline"]],
    ["an editor on a cancel", { kind: "cancel", approveLabel: "Cancel order", can: { approve: false, always: false, decline: false } }, []],
    ["a failed one, tried again", { state: "failed", why: "Shopify could not be reached.", can: { approve: true, always: false, decline: true } }, ["Allow once", "Decline"]],
    ["an unknown outcome", { state: "unknown", why: "Check order #1007 in Shopify.", can: { approve: false, always: false, decline: true } }, ["Decline"]],
  ])("for %s", async (_n, over, expected) => {
    await open(wa({ orderRequest: req(over) }));
    expect(labels()).toEqual(expected);
    if ((over as { why?: string }).why) expect(card()!.textContent).toContain((over as { why: string }).why);
  });

  it("Allow once on an address sends the decision at once, shows the api's message and re-reads", async () => {
    h.post.mockResolvedValue({ ok: true, message: "Address change sent to Shopify.", orderRequest: null });
    await open(wa());
    const gets = h.get.mock.calls.length;
    await click(btn("Allow once", card()!)!);
    await flush();
    expect(h.post).toHaveBeenCalledWith(`/v1/meta/whatsapp/conversations/${encodeURIComponent("whatsapp:111:919800000000")}/order-request/${ID}`, { decision: "once" });
    expect(h.toast.success).toHaveBeenCalledWith("Address change sent to Shopify.");
    expect(h.get.mock.calls.length).toBeGreaterThan(gets);
  });
  it("Decline sends at once, with no dialog", async () => {
    h.post.mockResolvedValue({ ok: true, message: "Declined.", orderRequest: null });
    await open(wa());
    await click(btn("Decline", card()!)!);
    await flush();
    expect(h.post.mock.calls[0][1]).toEqual({ decision: "decline" });
    expect(document.querySelector('[data-slot="confirm-action"]')).toBeNull();
  });
  it("Always allow asks first, with the standing sentence, and sends only on confirm", async () => {
    h.post.mockResolvedValue({ ok: true, message: "Done.", orderRequest: null });
    await open(wa());
    await click(btn("Always allow", card()!)!);
    const dlg = document.querySelector('[data-slot="confirm-action"]')!;
    expect(dlg.textContent).toContain("without asking you");
    expect(dlg.textContent).toContain("Changes the delivery address on order #1007.");
    expect(h.post).not.toHaveBeenCalled();
    await click(btn("Always allow", dlg)!);
    await flush();
    expect(h.post.mock.calls[0][1]).toEqual({ decision: "always" });
  });
  it("a cancel asks first with the api's sentence; Cancel in the dialog sends nothing", async () => {
    await open(wa({ orderRequest: req({ kind: "cancel", approveLabel: "Cancel order", confirm: "Cancels order #1007 in Shopify.", can: { approve: true, always: false, decline: true } }) }));
    await click(btn("Cancel order", card()!)!);
    const dlg = document.querySelector('[data-slot="confirm-action"]')!;
    expect(dlg.textContent).toContain("Cancels order #1007 in Shopify.");
    await click(btn("Cancel", dlg)!);
    await flush();
    expect(h.post).not.toHaveBeenCalled();
  });
  it("disables all buttons while it runs, and brings them back with the error toast", async () => {
    let fail!: (e: unknown) => void;
    h.post.mockImplementation(() => new Promise((_r, rej) => { fail = rej; }));
    await open(wa());
    await click(btn("Allow once", card()!)!);
    await flush();
    expect([...card()!.querySelectorAll("button")].every((b) => b.disabled)).toBe(true);
    await act(async () => fail(new ApiError("ALREADY_SHIPPED", "Order #1007 has already shipped.", 409)));
    await flush();
    expect(h.toast.error).toHaveBeenCalledWith("Order #1007 has already shipped.");
    expect([...card()!.querySelectorAll("button")].every((b) => !b.disabled)).toBe(true);
  });
});
