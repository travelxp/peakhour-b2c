// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UIMessage } from "ai";
import { act } from "react";
import { installDomStubs, mount, click, settle, type Mounted } from "./__tests__/dom";

/** Ask follows the answer (re-sticks on every send) and reopens a saved thread after a hard refresh. */
const h = vi.hoisted(() => ({
  chat: { messages: [] as unknown[], status: "ready", error: undefined as unknown },
  sendMessage: vi.fn(),
  regenerate: vi.fn(),
  scrollToEnd: vi.fn(),
  get: vi.fn(),
  businessId: "b1",
}));
vi.mock("@/hooks/use-ask", () => ({ useAsk: (_id: string, o?: { initialMessages?: unknown[] }) => ({ ...h.chat, messages: h.chat.messages.length ? h.chat.messages : (o?.initialMessages ?? []), sendMessage: h.sendMessage, sendChecked: async () => true, stop: vi.fn(), regenerate: h.regenerate }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/ask" }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCost: () => null }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ org: { _id: "o1" }, orgs: [{ _id: "o1", role: "admin" }], business: { _id: h.businessId }, businesses: [], switchBusiness: vi.fn() }),
}));
vi.mock("@/lib/api", () => ({ api: { post: vi.fn(), get: h.get }, API_BASE_URL: "x", getCsrfToken: async () => "t", ApiError: class extends Error {} }));
await import("./ask-markdown");
const { AskConversation } = await import("./ask-conversation");
const { AskWorkspace } = await import("./ask-workspace");

let m: Mounted;
beforeAll(installDomStubs);
beforeEach(() => {
  h.chat = { messages: [], status: "ready", error: undefined };
  h.businessId = "b1";
  h.sendMessage.mockReset();
  h.regenerate.mockReset();
  h.scrollToEnd.mockReset();
  h.get.mockReset().mockImplementation(async (url: string) => (url.includes("/examples") ? { area: null, questions: [], reads: [] } : { labels: {}, threads: [] }));
});
afterEach(() => m?.unmount());

const user = (id: string, t: string) => ({ id, role: "user", parts: [{ type: "text", text: t }] }) as UIMessage;
const ai = (id: string, parts: unknown[]) => ({ id, role: "assistant", parts }) as UIMessage;
/** Counts presses of the "Jump to the latest message" control, which is what a send presses to follow the answer. */
const jumpPresses = () => {
  const jump = document.querySelector<HTMLElement>('[aria-label="Jump to the latest message"]')!;
  jump.addEventListener("click", () => h.scrollToEnd());
};
const view = (p: Partial<React.ComponentProps<typeof AskConversation>> = {}) => <AskConversation threadId="t1" autoFocus={false} {...p} />;

describe("the view follows the answer", () => {
  it("puts the view back on the end when an example question is sent", async () => {
    m = await mount(view());
    jumpPresses();
    await click(m.container.querySelector('[data-slot="ask-empty"] button')!);
    expect(h.sendMessage).toHaveBeenCalledTimes(1);
    expect(h.scrollToEnd).toHaveBeenCalled();
  });
  it("puts the view back on the end on a retry", async () => {
    h.chat = { messages: [user("u1", "q"), ai("a1", [{ type: "text", text: "partial" }])], status: "ready", error: undefined };
    m = await mount(view());
    jumpPresses();
    const retry = [...m.container.querySelectorAll("button")].find((b) => /regenerate/i.test(b.textContent ?? ""));
    await click(retry!);
    expect(h.regenerate).toHaveBeenCalled();
    expect(h.scrollToEnd).toHaveBeenCalled();
  });
});

describe("a reopened thread whose reply failed", () => {
  it("keeps the question visible with Retry, draws no empty answer bubble, and does not ask again", async () => {
    const saved = [user("u1", "How are sales?")];
    h.chat = { messages: saved, status: "ready", error: undefined };
    m = await mount(view({ initialMessages: saved, initialInput: "How are sales?", sendInitial: true }));
    expect(h.sendMessage).not.toHaveBeenCalled();
    expect(m.container.textContent).toContain("How are sales?");
    const note = m.container.querySelector('[data-slot="ask-unanswered"]')!;
    expect(note.textContent).toContain("no answer yet");
    await click(note.querySelector("button")!);
    expect(h.regenerate).toHaveBeenCalledTimes(1);
  });
  it("does not draw an assistant message that holds nothing", async () => {
    const msgs = [user("u1", "How are sales?"), ai("a1", [{ type: "step-start" }])];
    h.chat = { messages: msgs, status: "ready", error: new Error("boom") };
    m = await mount(view({ initialMessages: msgs }));
    expect(m.container.querySelectorAll('[data-slot="ask-message"][data-role="assistant"]')).toHaveLength(0);
    expect(m.container.textContent).toContain("How are sales?");
  });
});

describe("a stopped question with no text yet", () => {
  it("keeps its Stopped note and a Retry, though the empty assistant message is not drawn", async () => {
    h.chat = { messages: [user("u1", "Long question"), ai("a1", [{ type: "step-start" }])], status: "streaming", error: undefined };
    m = await mount(view());
    await click(m.container.querySelector('button[aria-label="Stop answering"]')!);
    h.chat = { ...h.chat, status: "ready" };
    await m.rerender(view());
    expect(m.container.querySelector('[data-slot="stopped"]')?.textContent).toContain("Stopped before an answer came");
    expect(m.container.querySelectorAll('[data-slot="ask-message"][data-role="assistant"]')).toHaveLength(0);
    const retry = [...m.container.querySelectorAll("button")].find((b) => /retry answer/i.test(b.textContent ?? ""));
    await click(retry!);
    expect(h.regenerate).toHaveBeenCalledTimes(1);
  });
});

describe("a reopened thread that may be mid-answer", () => {
  it("says so, reads the thread once more after a wait (about 20 s), and shows the longer transcript", async () => {
    {
      const saved = [user("u1", "How are sales?")];
      const refetch = vi.fn(async () => [user("u1", "How are sales?"), ai("a1", [{ type: "text", text: "Sales are up." }])]);
      const setMessages = vi.fn();
      h.chat = { messages: saved, status: "ready", error: undefined, setMessages } as typeof h.chat;
      m = await mount(view({ initialMessages: saved, reopened: { arriving: true, refetch, refetchAfterMs: 150 } }));
      expect(m.container.querySelector('[data-slot="ask-arriving"]')?.textContent).toContain("An answer may still be arriving");
      expect(refetch).not.toHaveBeenCalled();
      await settle(400);
      expect(refetch).toHaveBeenCalledTimes(1);
      expect(setMessages).toHaveBeenCalledTimes(1);
      expect(m.container.querySelector('[data-slot="ask-arriving"]')).toBeNull();
    }
  });
  it("does not say so for a thread that is settled, and reads again on the next send", async () => {
    const saved = [user("u1", "q"), ai("a1", [{ type: "text", text: "a" }])];
    const refetch = vi.fn(async () => saved);
    h.chat = { messages: saved, status: "ready", error: undefined };
    m = await mount(view({ initialMessages: saved, reopened: { arriving: false, refetch } }));
    expect(m.container.querySelector('[data-slot="ask-arriving"]')).toBeNull();
    await click(m.container.querySelector('[data-slot="ask-message"] button, button'));
    h.chat = { ...h.chat };
    const box = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Ask Peakhour"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "next");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(h.sendMessage).toHaveBeenCalledTimes(1);
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe("reopening a saved thread", () => {
  const ws = (onGone = vi.fn()) => ({
    onGone,
    node: <AskWorkspace threadId="ask-aaaaaaaa-1" resume onOpenThread={vi.fn()} onThreadGone={onGone} showRecent={false} autoFocus={false} sendInitial initialInput="again" />,
  });
  it("opens the saved messages for the business that is open, without sending anything", async () => {
    h.get.mockImplementation(async (url: string) => (url.includes("/threads/") ? { threadId: "ask-aaaaaaaa-1", businessId: "b1", messages: [user("u1", "Earlier question"), ai("a1", [{ type: "text", text: "Earlier answer" }])] } : { labels: {}, questions: [] }));
    const { node, onGone } = ws();
    m = await mount(node);
    await settle();
    expect(m.container.textContent).toContain("Earlier question");
    expect(h.sendMessage).not.toHaveBeenCalled();
    expect(onGone).not.toHaveBeenCalled();
  });
  it("never reopens a thread of another business: it starts fresh instead", async () => {
    h.get.mockImplementation(async (url: string) => (url.includes("/threads/") ? { threadId: "ask-aaaaaaaa-1", businessId: "OTHER", messages: [user("u1", "Secret")] } : { labels: {} }));
    const { node, onGone } = ws();
    m = await mount(node);
    await settle();
    expect(onGone).toHaveBeenCalledWith("ask-aaaaaaaa-1");
    expect(m.container.textContent).not.toContain("Secret");
  });
  it("starts fresh, quietly, on a 404", async () => {
    h.get.mockImplementation(async (url: string) => {
      if (url.includes("/threads/")) throw Object.assign(new Error("not found"), { status: 404 });
      return { labels: {} };
    });
    const { node, onGone } = ws();
    m = await mount(node);
    await settle();
    expect(onGone).toHaveBeenCalledWith("ask-aaaaaaaa-1");
    expect(m.container.textContent).not.toMatch(/could not|try again|error/i);
  });
});
