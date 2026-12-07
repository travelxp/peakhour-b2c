// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UIMessage } from "ai";
import { installDomStubs, mount, click, byName, settle, type Mounted } from "./__tests__/dom";

const h = vi.hoisted(() => ({
  chat: { messages: [] as unknown[], status: "ready", error: undefined as unknown },
  sendMessage: vi.fn(),
  sendFails: false,
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
}));
vi.mock("@/hooks/use-ask", () => ({ useAsk: () => ({ ...h.chat, sendMessage: h.sendMessage, sendChecked: async (...a: unknown[]) => { await h.sendMessage(...a); return !h.sendFails; }, stop: vi.fn(), regenerate: vi.fn() }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/overview" }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCost: () => null }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [{ _id: "o1", role: "admin" }], business: { _id: "b1" }, switchBusiness: vi.fn() }) }));
vi.mock("@/lib/api", () => ({ api: { post: h.post, get: h.get, put: h.put, patch: h.patch }, API_BASE_URL: "x", getCsrfToken: async () => "t", ApiError: class extends Error {} }));

await import("./ask-markdown");
const { AskConversation } = await import("./ask-conversation");

let m: Mounted;
beforeAll(installDomStubs);
beforeEach(() => {
  h.chat = { messages: [], status: "ready", error: undefined };
  h.sendFails = false;
  h.sendMessage.mockReset().mockResolvedValue(undefined);
  h.post.mockReset().mockResolvedValue({});
  h.get.mockReset().mockImplementation(async (url: string) => (url.includes("/examples") ? { area: null, questions: [], reads: [] } : { labels: {} }));
});
afterEach(() => m?.unmount());

const user = (id: string, t: string, metadata?: unknown) => ({ id, role: "user", parts: [{ type: "text", text: t }], ...(metadata ? { metadata } : {}) }) as UIMessage;
const CHOICE = { type: "choice", title: "Which business?", options: [{ value: "a", label: "Table Story" }, { value: "b", label: "Walk Club" }], submitLabel: "Use this business" };
const uiPart = (output: unknown, id = "call_ui") => ({ type: "tool-ui", toolCallId: id, state: "output-available", input: {}, output });
const ai = (parts: unknown[]) => ({ id: "a1", role: "assistant", parts }) as UIMessage;
/** The parts load lazily (their own chunk): wait until one is drawn. */
async function loaded(sel = '[data-slot^="answer-"]') {
  for (let i = 0; i < 100 && !m.container.querySelector(sel); i++) await settle(30);
}
const view = () => <AskConversation threadId="t1" autoFocus={false} />;

describe("answer parts in the thread", () => {
  it("draws the part after the sentence, with no 'reading' chip for the ui tool", async () => {
    h.chat.messages = [user("u1", "Show my orders"), ai([{ type: "text", text: "Which one?" }, uiPart({ label: "Setting up your answer", parts: [CHOICE] })])];
    m = await mount(view());
    await loaded();
    expect(m.container.querySelector('[data-slot="tool-chip"]')).toBeNull();
    const assistant = m.container.querySelector('[data-role="assistant"]')!;
    const html = assistant.innerHTML;
    expect(html.indexOf("Which one?")).toBeGreaterThan(-1);
    expect(html.indexOf("Which one?")).toBeLessThan(html.indexOf('data-slot="answer-choice"'));
  });

  it("a pick is sent as the member's next message with its structured answer, and the part becomes read-only", async () => {
    h.chat.messages = [user("u1", "Show my orders"), ai([uiPart({ label: "x", parts: [CHOICE] })])];
    m = await mount(view());
    await loaded();
    await click(m.container.querySelector('[role="radio"]'));
    await click(byName("Use this business"));
    expect(h.sendMessage).toHaveBeenCalledWith({ text: "Table Story [a] (answer to: Which business?)", metadata: { answer: { key: "call_ui.0", kind: "choice", value: "a" } } }, { body: { usePage: true } });
  });

  it("a pick is also remembered by the api (the answered route), as a saved setting is", async () => {
    h.chat.messages = [user("u1", "Show my orders"), ai([uiPart({ label: "x", parts: [CHOICE] }, "call_remember")])];
    m = await mount(view());
    await loaded();
    await click(m.container.querySelector('[role="radio"]'));
    await click(byName("Use this business"));
    await settle(30);
    expect(h.post).toHaveBeenCalledWith("/v1/ask/threads/t1/parts/call_remember.0/answered");
  });

  it("a send that fails leaves the part unremembered (it can be answered again)", async () => {
    h.sendFails = true; // the real SDK RESOLVES sendMessage and ends in status "error": the hook reports it as not sent (use-ask.test.tsx)
    h.chat.messages = [user("u1", "Show my orders"), ai([uiPart({ label: "x", parts: [CHOICE] }, "call_fail")])];
    m = await mount(view());
    await loaded();
    await click(m.container.querySelector('[role="radio"]'));
    await click(byName("Use this business"));
    await settle(30);
    expect(h.post).not.toHaveBeenCalledWith("/v1/ask/threads/t1/parts/call_fail.0/answered");
  });

  it("while a reply streams, no part on an EARLIER message can submit", async () => {
    h.chat.messages = [user("u1", "pick"), ai([uiPart({ label: "x", parts: [CHOICE] }, "call_busy")]), user("u2", "never mind"), { id: "a2", role: "assistant", parts: [{ type: "text", text: "Sure" }] } as UIMessage];
    h.chat.status = "streaming";
    m = await mount(view());
    await loaded();
    await click(m.container.querySelector('[role="radio"]'));
    expect((byName("Use this business") as HTMLButtonElement).disabled).toBe(true);
  });

  it("with the reply in the transcript, the part is read-only and says what was answered (so a reload shows it)", async () => {
    const reply = "Walk Club [b] (answer to: Which business?)";
    h.chat.messages = [user("u1", "Show my orders"), ai([uiPart({ label: "x", parts: [CHOICE] })]), user("u2", reply, { answer: { key: "call_ui.0", kind: "choice", value: "b" } })];
    m = await mount(view());
    await loaded();
    expect(m.container.querySelector('[data-slot="answer-choice"][data-answered]')?.textContent).toContain(`You answered: ${reply}`);
    expect(byName("Use this business")).toBeNull();
  });

  it("a saved setting is remembered on the thread (the api's answered route) and its part turns read-only at once", async () => {
    const PLAN_ID = "a".repeat(24);
    const row = { key: "frequency_cap", group: "Ad set", label: "Frequency cap", type: "number", default: null, startText: "No cap", availability: "editable", flags: [], editableLive: false };
    const plan = { id: PLAN_ID, name: "Diwali", status: "draft", currency: "INR", channelSettings: {}, brief: { goal: "orders", text: "x" }, apps: {}, audienceIds: [], creativeIds: [], productIds: [] };
    h.get.mockImplementation(async (url: string) => (url.startsWith("/v1/growth/plans/") ? { plan } : url.includes("/examples") ? { area: null, questions: [], reads: [] } : { labels: {} }));
    h.patch.mockResolvedValue({ plan });
    h.chat.messages = [user("u1", "set it"), ai([uiPart({ label: "x", parts: [{ type: "setting_editor", planId: PLAN_ID, planName: "Diwali", currency: "INR", channel: "meta", row, canEdit: true }] }, "call_set")])];
    m = await mount(view());
    await loaded();
    await settle(80);
    await click(byName("Save frequency cap paused"));
    expect(h.patch).toHaveBeenCalledTimes(1);
    expect(h.post).toHaveBeenCalledWith("/v1/ask/threads/t1/parts/call_set.0/answered");
    expect(m.container.querySelector('[data-slot="answer-setting_editor"][data-answered]')?.textContent).toContain("Saved to the plan, paused");
    expect(byName("Save frequency cap paused")).toBeNull();
  });

  it("a ui output that was refused shows its reason like any not-available helper, and no part", async () => {
    h.chat.messages = [user("u1", "go"), ai([uiPart({ label: "Setting up your answer", notAvailable: { reason: "That plan has already started." } })])];
    m = await mount(view());
    await settle(30);
    expect(m.container.textContent).toContain("That plan has already started.");
    expect(m.container.querySelector('[data-slot^="answer-"]')).toBeNull();
  });

  it("a ui output from an old turn (a stub string) draws nothing and breaks nothing", async () => {
    h.chat.messages = [user("u1", "go"), ai([{ type: "tool-ui", toolCallId: "c", state: "output-available", output: "[earlier ui result omitted to save space]" }, { type: "text", text: "ok" }])];
    m = await mount(view());
    await settle(30);
    expect(m.container.querySelector('[data-slot^="answer-"]')).toBeNull();
    expect(m.container.textContent).toContain("ok");
  });

  it("the submit waits while the answer is streaming", async () => {
    // a module-level memory keeps answered keys per thread for the session, so this part has its own id
    h.chat = { messages: [user("u1", "go"), ai([uiPart({ label: "x", parts: [CHOICE] }, "call_stream")])], status: "streaming", error: undefined };
    m = await mount(view());
    await loaded();
    expect((byName("Use this business") as HTMLButtonElement | null)?.disabled).toBe(true);
  });
});
