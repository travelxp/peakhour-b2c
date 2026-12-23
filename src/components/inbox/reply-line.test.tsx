// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createComposerStore } from "@/lib/wa-inbox-reply";

/**
 * INBOX (Console redesign): the ONE line above the reply box, Done, full screen and India time, in the real pane against the api's contract with
 * fixtures. Only the api, the router, the toasts and the signed-in business are replaced.
 */

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toast: { success: vi.fn(), error: vi.fn() }, role: { current: "owner" as string } }));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/dashboard/inbox" }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: h.post, patch: vi.fn(async () => ({})), put: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { _id: "u1" }, org: { _id: "o1" }, orgs: [], business: { _id: "b1", name: "Shop" } }) }));

const { ConversationsPane } = await import("./conversations-pane");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WORDS = "Is the Christmas hamper eggless?";
const ID = "a1b2c3d4e5f6a1b2c3d4e5f6";
const TID = "whatsapp:111:919800000000";
const MIN = 60_000;
let root: Root | null = null;
let host: HTMLElement;
let store: ReturnType<typeof createComposerStore>;
let deskHours: unknown = null;
let listRows: object[] = [];
let settings: { whatsappOrderOnly: { on: boolean; keepOtherChatsOut: boolean; autoAddressChanges: boolean } };

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  deskHours = null;
  listRows = [];
  Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
  settings = { whatsappOrderOnly: { on: false, keepOtherChatsOut: false, autoAddressChanges: false } };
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
  id: ID, kind: "address", state: "waiting", title: "Wants a new delivery address", detail: "14 Marine Drive, Kochi 682031", askedAt: "2026-12-17T04:00:00.000Z", why: null, orderLabel: "#1007",
  approveLabel: "Allow once", confirm: "Changes the delivery address on order #1007.", can: { approve: true, always: true, decline: true }, ...over,
});
const messages = [{ role: "user", content: WORDS, timestamp: "2026-12-17T12:14:00.000Z" }];
const wa = (over: object = {}) => ({ threadId: TID, channel: "whatsapp", contactName: "Lakshmi R.", status: "active", needsYou: false, messages, replyWindowEndsAt: new Date(Date.now() + 10 * 60 * MIN).toISOString(), ...over });

type Thread = Record<string, unknown>;
async function open(thread: Thread, role = "owner", hang = false) {
  let current = thread;
  h.get.mockImplementation((path: string) => {
    const p = String(path);
    if (p.endsWith(encodeURIComponent(String(current.threadId)))) return hang ? new Promise(() => {}) : Promise.resolve({ conversation: current, thread: current, ...current });
    if (p.includes("/v1/inbox-desk/team-zone")) return Promise.resolve({ hoursTimeZone: (deskHours as { timezone?: string } | null)?.timezone ?? null, businessTimeZone: null });
    if (p.includes("/v1/inbox-desk/settings")) return Promise.resolve({ settings: { aiPaused: false, hours: deskHours }, ...settings, whatsappOrderOnlyCopy: { title: "T", on: "on", off: "off", keepOutTitle: "k", keepOut: "k", note: "n" } });
    if (p.includes("members")) return Promise.resolve({ members: [{ userId: "u2", name: "Joseph", email: "j@x.com" }] });
    // the lists answer (empty) so a re-read after a write settles; anything else never does
    if (p.includes("storefront-chats")) return Promise.resolve({ conversations: [], chats: [], items: [], nextCursor: null });
    if (/conversations(\?|$)/.test(p)) return Promise.resolve({ conversations: listRows, chats: [], items: [], nextCursor: null });
    return new Promise(() => {});
  });
  store = createComposerStore();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const render = () => root!.render(<QueryClientProvider client={client}><ConversationsPane role={role} selected={String(thread.threadId)} onSelect={() => {}} composerStore={store} /></QueryClientProvider>);
  act(render);
  for (let i = 0; i < (hang ? 20 : 400) && !host.querySelector('[data-testid="reply-area"]'); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
  await flush();
  return { change: async (next: Thread) => { current = next; act(() => void client.invalidateQueries({ queryKey: ["wa-thread"] })); await flush(); } };
}
const flush = async () => { for (let i = 0; i < 4; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 15)))); };
const click = async (el: Element | undefined | null) => { await act(async () => { (el as HTMLElement).click(); }); await flush(); };
const area = () => host.querySelector('[data-testid="reply-area"]')!;
const lineText = () => area().querySelector('[role="group"]')?.textContent ?? "";
const btn = (label: string, within: ParentNode = host) => [...within.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;

describe("who is replying", () => {
  it("the assistant: one line and a Take over that posts the handoff", async () => {
    h.post.mockResolvedValue({});
    await open(wa());
    expect(lineText()).toContain("The assistant is replying.");
    await click(btn("Take over", area()));
    expect(h.post).toHaveBeenCalledWith(`/v1/meta/whatsapp/conversations/${encodeURIComponent(TID)}/handoff`);
    expect(h.toast.success).toHaveBeenCalledWith("You took over.");
  });
  it("there is only ONE line, and none of the old banners or bars", async () => {
    await open(wa());
    expect(area().querySelectorAll('[role="group"][data-testid^="reply-line"], [data-testid="order-request"], [data-testid="teach-card"]')).toHaveLength(1);
    for (const old of ["with-person-banner", "take-over-bar", "handover-note"]) expect(host.querySelector(`[data-testid="${old}"]`)).toBeNull();
  });
  it("you: 'You're replying. The assistant is paused.' and Hand back asks first, then posts the resume", async () => {
    h.post.mockResolvedValue({});
    await open(wa({ status: "escalated", escalatedBy: "u1", escalatedAt: "2026-12-17T04:00:00.000Z" }));
    expect(lineText()).toContain("You’re replying. The assistant is paused.");
    await click(btn("Hand back", area()));
    expect(h.post).not.toHaveBeenCalled();
    const dlg = document.querySelector('[data-slot="confirm-action"]')!;
    expect(dlg.textContent).toContain("Hand back to the assistant?");
    expect(dlg.textContent).toContain("It will answer Lakshmi’s next message.");
    await click(btn("Hand back", dlg));
    expect(h.post.mock.calls[0][0]).toBe(`/v1/meta/whatsapp/conversations/${encodeURIComponent(TID)}/resume`);
  });
  it("a teammate: names them, not 'you'", async () => {
    await open(wa({ status: "escalated", escalatedBy: "u2", escalatedAt: "2026-12-17T04:00:00.000Z" }));
    expect(lineText()).toMatch(/(Joseph|A teammate) is replying\. The assistant is paused\./);
    expect(lineText()).not.toContain("You’re replying");
  });
  it("an api that does not say who holds it reads 'With a person', not the team hand-over wording", async () => {
    await open(wa({ status: "escalated" }));
    expect(lineText()).toContain("With a person.");
    expect(lineText()).not.toContain("Needs:");
  });
  it("Hand back stays reachable from the header menu while a request holds the line", async () => {
    await open(wa({ status: "escalated", escalatedBy: "u1", orderRequest: req() }));
    expect(btn("Hand back", area())).toBeUndefined();
    const trigger = host.querySelector('[data-testid="header-more"]') as HTMLElement;
    await act(async () => {
      trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }));
      trigger.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();
    expect([...document.querySelectorAll('[role="menuitem"]')].some((i) => i.textContent === "Hand back to the assistant")).toBe(true);
  });
  it("the team: 'Needs:' and what the assistant noted", async () => {
    await open(wa({ status: "escalated", escalatedBy: null, handOverNote: { text: "bulk price for 12 hampers", at: null } }));
    expect(lineText()).toContain("Needs: bulk price for 12 hampers");
    expect(btn("Hand back", area())).toBeDefined();
  });
  it("after Take over the note of what the shopper needs stays in the line", async () => {
    await open(wa({ status: "escalated", escalatedBy: "u1", handOverNote: { text: "bulk price for 12 hampers", at: null } }));
    expect(lineText()).toContain("You’re replying. The assistant is paused.");
    expect(lineText()).toContain("Needs: bulk price for 12 hampers");
  });
  it("and it stays in view beside any other line that holds the slot (the countdown here)", async () => {
    await open(wa({ status: "escalated", escalatedBy: "u1", handOverNote: { text: "bulk price for 12 hampers", at: null }, replyWindowEndsAt: new Date(Date.now() + 38 * MIN).toISOString() }));
    expect(area().querySelector('[data-testid="reply-line-window"]')).not.toBeNull();
    expect(area().querySelector('[data-testid="reply-line-needs"]')!.textContent).toContain("Needs: bulk price for 12 hampers");
    expect(btn("Hand back", area().querySelector('[data-testid="reply-line-window"]')!)!.getAttribute("data-agent-confirm")).toMatch(/Hands this conversation back/);
  });
  it("a viewer still sees who holds it and what the shopper needs, with no button and no box", async () => {
    await open(wa({ status: "escalated", escalatedBy: null, handOverNote: { text: "bulk price", at: null } }), "viewer");
    expect(area().querySelector('[data-testid="reply-line-who"]')!.textContent).toContain("Needs: bulk price");
    expect(btn("Hand back", area())).toBeUndefined();
    expect(area().textContent).toContain("Editor access");
  });
});

describe("the reply time shows only in the last 2 hours", () => {
  it("not with 10 hours left", async () => {
    await open(wa());
    expect(area().querySelector('[data-testid="reply-line-window"]')).toBeNull();
  });
  it("not with 2 hours and a minute left", async () => {
    await open(wa({ replyWindowEndsAt: new Date(Date.now() + 121 * MIN).toISOString() }));
    expect(area().querySelector('[data-testid="reply-line-window"]')).toBeNull();
  });
  it("with 38 minutes left: 'Reply by …' in India time and the minutes, replacing the who line, and Take over is still there", async () => {
    await open(wa({ replyWindowEndsAt: new Date(Date.now() + 38 * MIN + 20_000).toISOString() }));
    const w = area().querySelector('[data-testid="reply-line-window"]')!;
    expect(w.textContent).toMatch(/Reply by \d{1,2}:\d{2} (am|pm)\. 38 minutes left\./);
    expect(area().querySelector('[data-testid="reply-line-who"]')).toBeNull();
    expect(btn("Take over", w)).toBeDefined();
  });
  it("shows the clock in the BUSINESS's zone: a UK business reads UK time, not India time", async () => {
    deskHours = { enabled: true, timezone: "Europe/London", days: [] };
    const end = Date.now() + 38 * MIN + 20_000;
    await open(wa({ replyWindowEndsAt: new Date(end).toISOString() }));
    await flush();
    const want = new Date(end).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Europe/London" }).toLowerCase();
    expect(area().querySelector('[data-testid="reply-line-window"]')!.textContent).toContain(`Reply by ${want}.`);
    const { setTeamTimeZone } = await import("@/lib/team-time-zone");
    setTeamTimeZone(undefined);
  });
  it("the header no longer carries a window badge", async () => {
    await open(wa({ replyWindowEndsAt: new Date(Date.now() + 38 * MIN).toISOString() }));
    expect(host.querySelector('[data-testid="thread-header"]')!.textContent).not.toMatch(/left to reply|window/i);
  });
  it("over: WhatsApp says a template still works; the box is the template box", async () => {
    await open(wa({ replyWindowEndsAt: new Date(Date.now() - MIN).toISOString() }));
    expect(area().textContent).toContain("The 24-hour reply time is over. You can still send a template.");
  });
  it("over on Instagram: no template, 'You can reply when they write again.'", async () => {
    await open(wa({ threadId: `instagram:111:${"b".repeat(32)}`, channel: "instagram", replyWindowEndsAt: new Date(Date.now() - MIN).toISOString() }));
    expect(area().textContent).toContain("The 24-hour reply time is over. You can reply when they write again.");
    expect(area().querySelector("textarea")).toBeNull();
  });
});

describe("the header name of a conversation that is not in the list", () => {
  const header = () => host.querySelector("h2")?.textContent;
  it("an unnamed Instagram chat opened from a link (not in the list, e.g. while the list is on WhatsApp) never reads 'WhatsApp contact'", async () => {
    await open(wa({ threadId: `instagram:111:${"b".repeat(32)}`, channel: "instagram", contactName: null }));
    expect(header()).toBe("Instagram contact");
  });
  it("an unnamed Messenger chat reads Messenger contact, and a hash is never the name", async () => {
    await open(wa({ threadId: `messenger:111:${"8ba3ced6b74326aec9f6877bfc4c0fa1"}`, channel: "messenger", contactName: null }));
    expect(header()).toBe("Messenger contact");
    expect(host.textContent).not.toContain("8ba3ced6b74326aec9f6877bfc4c0fa1");
  });
  it("a deep-linked Instagram chat never flashes 'WhatsApp contact' while its thread is still loading", async () => {
    await open(wa({ threadId: `instagram:111:${"b".repeat(32)}`, channel: "instagram", contactName: null }), "owner", true);
    expect(header()).toBe("Instagram contact");
  });
  it("a deep-linked WhatsApp chat with a number shows it masked, before and after the thread loads", async () => {
    const t = wa({ threadId: "whatsapp:111:919800000678", contactName: null });
    await open(t, "owner", true);
    expect(header()).toBe("•••••••••678");
    act(() => root!.unmount());
    root = null;
    host.remove();
    await open(t);
    expect(header()).toBe("•••••••••678");
    const send = [...host.querySelectorAll("[data-agent-confirm]")].map((e) => e.getAttribute("data-agent-confirm"));
    expect(send).toEqual(expect.arrayContaining([expect.stringContaining("Sends this reply to •••••••••678")]));
  });
  it("the thread has no name but the list row does: the header and the Send confirmation both read the row's name", async () => {
    const t = wa({ threadId: "whatsapp:111:919800000678", contactName: null });
    listRows = [{ threadId: "whatsapp:111:919800000678", waId: "919800000678", contactName: "Asha", channel: "whatsapp", status: "active", updatedAt: "2026-12-17T10:00:00Z", lastInboundAt: null, preview: "hi" }];
    await open(t);
    for (let i = 0; i < 10 && header() !== "Asha"; i++) await flush();
    expect(header()).toBe("Asha");
    const send = [...host.querySelectorAll("[data-agent-confirm]")].map((e) => e.getAttribute("data-agent-confirm"));
    expect(send).toEqual(expect.arrayContaining([expect.stringContaining("Sends this reply to Asha")]));
  });
  it("an unnamed row with a number and a hashed key: the list, the header and the confirmation show the same masked number", async () => {
    const key = `whatsapp:111:${"8ba3ced6b74326aec9f6877bfc4c0fa1"}`;
    listRows = [{ threadId: key, waId: "919800000678", contactName: null, channel: "whatsapp", status: "active", updatedAt: "2026-12-17T10:00:00Z", lastInboundAt: null, preview: "hi" }];
    await open(wa({ threadId: key, contactName: null }));
    for (let i = 0; i < 10 && header() !== "•••••••••678"; i++) await flush();
    expect(header()).toBe("•••••••••678");
    expect(host.querySelector("ul, [role=list]")?.textContent ?? host.textContent).toContain("•••••••••678");
    const send = [...host.querySelectorAll("[data-agent-confirm]")].map((e) => e.getAttribute("data-agent-confirm"));
    expect(send).toEqual(expect.arrayContaining([expect.stringContaining("Sends this reply to •••••••••678")]));
  });
  it("an unnamed WhatsApp chat with a hashed id reads WhatsApp contact; one with a number reads it masked", async () => {
    await open(wa({ threadId: `whatsapp:111:${"8ba3ced6b74326aec9f6877bfc4c0fa1"}`, contactName: null }));
    expect(header()).toBe("WhatsApp contact");
  });
  it("the Send confirmation names the same person as the header", async () => {
    await open(wa({ threadId: `whatsapp:111:${"8ba3ced6b74326aec9f6877bfc4c0fa1"}`, contactName: null }));
    const send = [...host.querySelectorAll("[data-agent-confirm]")].map((e) => e.getAttribute("data-agent-confirm"));
    expect(send.length).toBeGreaterThan(0);
    expect(send).toEqual(expect.arrayContaining([expect.stringContaining("WhatsApp contact")]));
  });
});

describe("after Allow: make address changes automatic", () => {
  const asked = (over: object = {}) => wa({ orderRequest: req(over) });
  async function allow(thread: Thread, role = "owner") {
    h.post.mockResolvedValue({ ok: true, message: "Address changed.", orderRequest: null });
    const view = await open(thread, role);
    const gone = { ...thread, orderRequest: null };
    await act(async () => { btn("Allow", host.querySelector('[data-testid="order-request"]')!)!.click(); });
    await view.change(gone);
  }
  it("is offered right after an Allow of an address, to an owner, while it is off", async () => {
    await allow(asked());
    expect(h.post.mock.calls[0][1]).toEqual({ decision: "once" });
    expect(lineText()).toContain("Change addresses automatically next time?");
    expect(lineText()).toContain("Only before an order ships.");
  });
  it("Turn on saves the existing setting, says where to change it, and offers Undo", async () => {
    await allow(asked());
    h.post.mockClear();
    h.post.mockResolvedValue({ whatsappOrderOnly: { on: false, keepOtherChatsOut: false, autoAddressChanges: true } });
    await click(btn("Turn on", area()));
    expect(h.post).toHaveBeenCalledWith("/v1/inbox-desk/whatsapp-order-only", { autoAddressChanges: true });
    expect(h.toast.success).toHaveBeenCalledWith("On. Change this in Settings › Autonomy.", expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) }));
    expect(lineText()).not.toContain("Change addresses automatically");
  });
  it("Not now hides it, and it stays hidden for 30 days (kept per business)", async () => {
    await allow(asked());
    await click(btn("Not now", area()));
    expect(lineText()).not.toContain("Change addresses automatically");
    expect(window.localStorage.getItem("peakhour.inbox.autoAddressOffer.v1:b1")).toBeTruthy();
    document.body.innerHTML = "";
    root = null;
    await allow(asked());
    expect(lineText()).not.toContain("Change addresses automatically");
  });
  it.each([
    ["an editor (the setting is an admin's)", "editor", asked()],
    ["a cancel (always asks)", "owner", asked({ kind: "cancel", approveLabel: "Cancel order", can: { approve: true, always: false, decline: true } })],
  ])("is never offered to %s", async (_n, role, thread) => {
    h.post.mockResolvedValue({ ok: true, message: "Done.", orderRequest: null });
    const view = await open(thread, role);
    const line = host.querySelector('[data-testid="order-request"]')!;
    await act(async () => { (btn("Allow", line) ?? btn("Cancel order", line))!.click(); });
    await flush();
    const dlg = document.querySelector('[data-slot="confirm-action"]');
    if (dlg) await click(btn("Cancel order", dlg));
    await view.change({ ...thread, orderRequest: null });
    expect(lineText()).not.toContain("Change addresses automatically");
  });
  it("is not offered when it is already on", async () => {
    settings.whatsappOrderOnly.autoAddressChanges = true;
    await allow(asked());
    expect(lineText()).not.toContain("Change addresses automatically");
  });
  it("a Decline never asks it", async () => {
    h.post.mockResolvedValue({ ok: true, message: "Declined.", orderRequest: null });
    const view = await open(asked());
    await click(btn("Decline", host.querySelector('[data-testid="order-request"]')!));
    await view.change(wa());
    expect(lineText()).not.toContain("Change addresses automatically");
  });
  it("the offer cannot follow the person to another customer (the area is keyed by thread)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(`${process.cwd()}/src/components/inbox/conversations-pane.tsx`, "utf8");
    expect(src).toMatch(/<ReplyArea\s+key=\{selected\}/);
  });
});

describe("Done is one button", () => {
  it("there is no status menu: a Done button posts done at once, with an Undo that reopens", async () => {
    h.post.mockResolvedValue({ done: true, resumed: false });
    await open(wa({ updatedAt: "2026-12-17T10:00:00.000Z" }));
    expect(host.querySelector('[aria-label="Conversation status"]')).toBeNull();
    expect(host.querySelector('[role="combobox"]')).toBeNull();
    await click(host.querySelector('[data-shortcut="done"]'));
    expect(h.post.mock.calls[0][0]).toBe(`/v1/meta/whatsapp/conversations/${encodeURIComponent(TID)}/done`);
    const [, opts] = h.toast.success.mock.calls.at(-1)!;
    expect(opts.action.label).toBe("Undo");
    h.post.mockResolvedValue({ done: false, resumed: false });
    await act(async () => opts.action.onClick());
    await flush();
    expect(h.post.mock.calls.at(-1)![0]).toBe(`/v1/meta/whatsapp/conversations/${encodeURIComponent(TID)}/reopen`);
  });
  const held = (over: object = {}) => wa({ status: "escalated", escalatedBy: "u1", escalatedAt: "2026-12-17T04:00:00.000Z", updatedAt: "2026-12-17T10:00:00.000Z", ...over });
  it("Done that would hand the chat back to the assistant asks first when a reply is unsent, naming the draft", async () => {
    h.post.mockResolvedValue({ done: true, resumed: true });
    await open(held());
    store.update(TID, { text: "Hi Lakshmi, yes to both." });
    await flush();
    expect(host.querySelector('[data-shortcut="done"]')!.getAttribute("data-agent-confirm")).toMatch(/hands it back to the assistant/);
    await click(host.querySelector('[data-shortcut="done"]'));
    expect(h.post).not.toHaveBeenCalled();
    const dlg = document.querySelector('[data-slot="confirm-action"]')!;
    expect(dlg.textContent).toContain("You have a reply written that has not been sent");
    await click(btn("Mark done anyway", dlg));
    expect(h.post.mock.calls[0][0]).toBe(`/v1/meta/whatsapp/conversations/${encodeURIComponent(TID)}/done`);
  });
  it("with nothing unsent it STILL asks (an accidental E must not hand the chat over); a Done that handed it back offers no Undo (Reopen cannot take it back)", async () => {
    h.post.mockResolvedValue({ done: true, resumed: true });
    await open(held());
    await click(host.querySelector('[data-shortcut="done"]'));
    expect(h.post).not.toHaveBeenCalled();
    const dlg = document.querySelector('[data-slot="confirm-action"]')!;
    expect(dlg.textContent).not.toContain("not been sent");
    await click(btn("Mark done", dlg));
    expect(h.post).toHaveBeenCalledTimes(1);
    expect(h.toast.success.mock.calls.at(-1)![1]).toBeUndefined();
  });
  it("a plain Done (the assistant holds nothing to hand back) carries no confirm note", async () => {
    await open(wa({ updatedAt: "2026-12-17T10:00:00.000Z" }));
    expect(host.querySelector('[data-shortcut="done"]')!.hasAttribute("data-agent-confirm")).toBe(false);
  });
  it("a Done conversation offers Reopen", async () => {
    await open(wa({ state: "done" }));
    expect(host.querySelector('[data-shortcut="done"]')!.textContent).toBe("Reopen");
  });
  it("a viewer has no Done", async () => {
    await open(wa(), "viewer");
    expect(host.querySelector('[data-shortcut="done"]')).toBeNull();
  });
});

describe("full screen", () => {
  const split = () => host.querySelector('[data-slot="queue-split"]')!;
  it("the icon beside search fills the window; the same icon, or Esc, brings it back; an unsent reply stays in the box", async () => {
    await open(wa());
    store.update(TID, { text: "Hi Lakshmi, yes to both." });
    await flush();
    expect(split().getAttribute("data-full")).toBeNull();
    await click(btn("Full screen") ?? host.querySelector('button[aria-label="Full screen"]'));
    expect(split().getAttribute("data-full")).toBe("true");
    expect(split().className).toContain("fixed inset-0");
    expect((host.querySelector("textarea") as HTMLTextAreaElement).value).toBe("Hi Lakshmi, yes to both.");
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(split().getAttribute("data-full")).toBeNull();
    expect((host.querySelector("textarea") as HTMLTextAreaElement).value).toBe("Hi Lakshmi, yes to both.");
    await click(host.querySelector('button[aria-label="Full screen"]'));
    await click(host.querySelector('button[aria-label="Exit full screen"]'));
    expect(split().getAttribute("data-full")).toBeNull();
  });
  it("Esc closes an open dialog first and leaves full screen on", async () => {
    await open(wa());
    await click(host.querySelector('button[aria-label="Full screen"]'));
    const d = document.createElement("div");
    d.setAttribute("role", "dialog");
    document.body.appendChild(d);
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(split().getAttribute("data-full")).toBe("true");
  });
  it("is hidden on a phone, where there is nothing to fill", async () => {
    await open(wa());
    expect(host.querySelector('button[aria-label="Full screen"]')!.className).toContain("max-lg:hidden");
  });
});

describe("times are on the held zone", () => {
  it("a message sent at 12:14 UTC reads 5:44 pm when the business is on India time, whatever the machine's zone", async () => {
    deskHours = { enabled: true, timezone: "Asia/Kolkata", days: [] };
    await open(wa());
    expect(host.textContent).toContain("5:44 pm");
  });
});

describe("the order label opens the order", () => {
  const ORDER_ID = "a1b2c3d4e5f60718293a4b5c";
  const link = () => [...host.querySelectorAll("[data-testid=\"order-request\"] a")].find((a) => /in Commerce/.test(a.textContent ?? "")) as HTMLAnchorElement | undefined;
  it("links to that order's row in Commerce > Orders when the api sends the order id", async () => {
    await open(wa({ orderRequest: req({ orderId: ORDER_ID, storeId: "b1b2c3d4e5f60718293a4b5c" }) }));
    // names the order's own store too: Orders shows one store at a time
    expect(link()?.getAttribute("href")).toBe(`/dashboard/commerce/orders?order=${ORDER_ID}&store=b1b2c3d4e5f60718293a4b5c`);
    expect(link()?.textContent).toBe("Open order #1007 in Commerce");
  });
  it("a bad id (a Shopify gid, \"123\") keeps the plain link to the Orders page", async () => {
    await open(wa({ orderRequest: req({ orderId: "gid://shopify/Order/5001" }) }));
    expect(link()?.getAttribute("href")).toBe("/dashboard/commerce/orders");
    document.body.innerHTML = "";
  });
  it("an older api without the id keeps the plain link to the Orders page", async () => {
    await open(wa({ orderRequest: req() }));
    expect(link()?.getAttribute("href")).toBe("/dashboard/commerce/orders");
  });
});
