// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UIMessage } from "ai";
import { act } from "react";
import { installDomStubs, mount, click, byName, settle, type Mounted } from "./__tests__/dom";

const h = vi.hoisted(() => ({
  chat: { messages: [] as unknown[], status: "ready", error: undefined as unknown },
  sendMessage: vi.fn(),
  stop: vi.fn(),
  regenerate: vi.fn(),
  feedback: vi.fn(),
  get: vi.fn(),
  path: "/dashboard/overview",
  examples: { area: null as string | null, questions: [] as string[], reads: [] as Array<{ area: string; text: string }> },
}));
vi.mock("@/hooks/use-ask", () => ({ useAsk: () => ({ ...h.chat, sendMessage: h.sendMessage, stop: h.stop, regenerate: h.regenerate }) }));
vi.mock("next/navigation", () => ({ usePathname: () => h.path }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCost: () => null }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [{ _id: "o1", role: "admin" }], business: { _id: "b1" }, switchBusiness: vi.fn() }) }));
vi.mock("@/lib/api", () => ({ api: { post: h.feedback, get: h.get }, API_BASE_URL: "x", getCsrfToken: async () => "t", ApiError: class extends Error {} }));

await import("./ask-markdown");
const { AskConversation } = await import("./ask-conversation");
const { AskToasts } = await import("./ask-toast");
const { createAgent } = await import("@ui-sdk/react/agent");

let m: Mounted;
beforeAll(installDomStubs);
beforeEach(() => {
  h.chat = { messages: [], status: "ready", error: undefined };
  h.path = "/dashboard/overview";
  h.sendMessage.mockReset();
  h.stop.mockReset();
  h.regenerate.mockReset();
  h.feedback.mockReset().mockResolvedValue({});
  h.get.mockReset().mockImplementation(async (url: string) => (url.includes("/examples") ? h.examples : { labels: {} }));
  h.examples = { area: null, questions: [], reads: [] };
});
afterEach(() => m?.unmount());

const user = (id: string, t: string) => ({ id, role: "user", parts: [{ type: "text", text: t }] }) as UIMessage;
const ai = (id: string, parts: unknown[], metadata?: unknown) => ({ id, role: "assistant", parts, metadata }) as UIMessage;
const txt = (t: string) => ({ type: "text", text: t });

async function type(el: HTMLElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function enter(el: HTMLElement) {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
  await settle();
}
const composer = () => byName("Ask Peakhour", document) as HTMLTextAreaElement;
const view = (p: Partial<React.ComponentProps<typeof AskConversation>> = {}) => <AskConversation threadId="t1" autoFocus={false} {...p} />;

describe("empty state", () => {
  it("shows only the area's name and a few example questions, and a pressed one is asked at once", async () => {
    h.path = "/dashboard/commerce/stock";
    m = await mount(view());
    const empty = m.container.querySelector('[data-slot="ask-empty"]')!;
    expect(empty.textContent).toContain("Commerce: try asking");
    expect(empty.textContent).not.toContain("Ask Peakhour reads");
    expect(empty.textContent).not.toContain("you confirm every action");
    const chips = [...empty.querySelectorAll("button")];
    expect(chips).toHaveLength(3);
    await click(chips[0]);
    expect(h.sendMessage).toHaveBeenCalledWith({ text: "Which products sold the most this month?" }, { body: { usePage: true } });
  });
  it("uses the api's example questions when it has them, the local ones while loading or on failure", async () => {
    h.path = "/dashboard/commerce/stock";
    h.examples = { area: "commerce", questions: ["Served one?", "Served two?"], reads: [{ area: "commerce", text: "your stock" }, { area: "home", text: "your sales" }] };
    m = await mount(view());
    const empty = m.container.querySelector('[data-slot="ask-empty"]')!;
    expect(h.get).toHaveBeenCalledWith("/v1/ask/examples?routeKey=commerce.stock");
    expect([...empty.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Served one?", "Served two?"]);
    m.unmount();
    h.get.mockImplementation(async () => {
      throw new Error("down");
    });
    m = await mount(view());
    expect([...m.container.querySelectorAll('[data-slot="ask-empty"] button')]).toHaveLength(3);
  });
  it("shows a running tool's chip from the api's labels", async () => {
    h.get.mockImplementation(async (url: string) => (url.includes("/labels") ? { labels: { sales_summary: "Reading your sales" } } : h.examples));
    h.chat = { messages: [user("u1", "q"), ai("a1", [{ type: "tool-sales_summary", toolCallId: "c1", state: "input-available" }])], status: "streaming", error: undefined };
    m = await mount(view());
    expect(m.container.querySelector('[data-slot="tool-chip"]')?.textContent).toBe("Reading your sales");
  });
  it("uses the general examples when the page chip is off", async () => {
    h.path = "/dashboard/presence/reviews";
    m = await mount(view({ usePage: false }));
    expect(m.container.textContent).toContain("Home: try asking");
  });
  it("seeds the composer", async () => {
    m = await mount(view({ initialInput: "Why did Instagram fall?" }));
    expect(composer().value).toBe("Why did Instagram fall?");
    expect(h.sendMessage).not.toHaveBeenCalled();
  });
  it("sends a question typed elsewhere as soon as the conversation opens, once, with nothing left in the composer", async () => {
    m = await mount(view({ initialInput: "What happened in my store in the last 7 days?", sendInitial: true }));
    expect(h.sendMessage).toHaveBeenCalledTimes(1);
    expect(h.sendMessage).toHaveBeenCalledWith({ text: "What happened in my store in the last 7 days?" }, { body: { usePage: true } });
    expect(composer().value).toBe("");
  });
  it("shows a read that never finished, in an answer that is no longer streaming, as not read and not as a spinner", async () => {
    h.chat = { messages: [user("u1", "q"), ai("a1", [{ type: "tool-snapshot", toolCallId: "c1", state: "input-available" }])], status: "ready", error: undefined };
    m = await mount(view());
    expect(m.container.querySelector('[data-slot="tool-chip"]')?.getAttribute("data-state")).toBe("error");
  });
});

describe("composer", () => {
  it("sends on Enter with the page hint, and clears", async () => {
    m = await mount(view({ usePage: false }));
    await type(composer(), "How are sales?");
    await enter(composer());
    expect(h.sendMessage).toHaveBeenCalledWith({ text: "How are sales?" }, { body: { usePage: false } });
    expect(composer().value).toBe("");
  });
  it("does not send an empty question", async () => {
    m = await mount(view());
    await enter(composer());
    expect(h.sendMessage).not.toHaveBeenCalled();
    expect(h.stop).not.toHaveBeenCalled();
  });
  it("stays usable while an answer streams: Enter queues the question, the Stop button stops, and the queue goes out when the answer ends", async () => {
    h.chat = { messages: [user("u1", "first")], status: "streaming", error: undefined };
    m = await mount(view());
    const box = composer();
    expect(box.disabled).toBe(false);
    await type(box, "second");
    await enter(box);
    expect(h.sendMessage).not.toHaveBeenCalled();
    expect(m.container.querySelector('[data-slot="ask-queue"]')?.textContent).toContain("Next: second");
    await click(byName("Stop answering"));
    expect(h.stop).toHaveBeenCalledOnce();
    expect(h.sendMessage).not.toHaveBeenCalled();
    h.chat = { messages: [user("u1", "first")], status: "ready", error: undefined };
    await m.rerender(view());
    expect(h.sendMessage).toHaveBeenCalledWith({ text: "second" }, { body: { usePage: true } });
  });
  it("says so when an answer is stopped before any text came", async () => {
    h.chat = { messages: [user("u1", "first")], status: "streaming", error: undefined };
    m = await mount(view());
    await click(byName("Stop answering"));
    h.chat = { messages: [user("u1", "first")], status: "ready", error: undefined };
    await m.rerender(view());
    expect(m.container.textContent).toContain("Stopped before an answer came.");
    expect(h.sendMessage).not.toHaveBeenCalled();
  });
  it("sends the queue when the chat leaves its busy state", async () => {
    h.chat = { messages: [user("u1", "first")], status: "streaming", error: undefined };
    m = await mount(view());
    await type(composer(), "second");
    await enter(composer());
    h.chat = { messages: [user("u1", "first")], status: "ready", error: undefined };
    await m.rerender(view());
    expect(h.sendMessage).toHaveBeenCalledTimes(1);
    expect(h.sendMessage).toHaveBeenCalledWith({ text: "second" }, { body: { usePage: true } });
    expect(m.container.querySelector('[data-slot="ask-queue"]')).toBeNull();
  });
  it("Enter on an empty box while streaming stops the answer; a queued question can be removed", async () => {
    h.chat = { messages: [user("u1", "first")], status: "streaming", error: undefined };
    m = await mount(view());
    await enter(composer());
    expect(h.stop).toHaveBeenCalledOnce();
    await type(composer(), "later");
    await enter(composer());
    await click(byName("Remove queued question: later"));
    expect(m.container.querySelector('[data-slot="ask-queue"]')).toBeNull();
  });
  it("shows the thinking state while submitted, and a Stop button", async () => {
    h.chat = { messages: [user("u1", "q")], status: "submitted", error: undefined };
    m = await mount(view());
    expect(m.container.querySelector('[data-slot="ask-thinking"]')).not.toBeNull();
    expect(byName("Stop answering")).not.toBeNull();
    expect(byName("Queue question")).not.toBeNull();
  });
});

describe("queue", () => {
  it("sends each queued question once, in order, even when sendMessage resolves late and status has not changed yet", async () => {
    h.chat = { messages: [user("u1", "first")], status: "streaming", error: undefined };
    const gates: Array<() => void> = [];
    h.sendMessage.mockImplementation(() => new Promise<void>((r) => gates.push(r)));
    m = await mount(view());
    for (const q of ["second", "third", "fourth"]) {
      await type(composer(), q);
      await enter(composer());
    }
    h.chat = { messages: [user("u1", "first")], status: "ready", error: undefined };
    await m.rerender(view());
    await m.rerender(view());
    await settle(50);
    expect(h.sendMessage.mock.calls.map((c) => c[0].text)).toEqual(["second"]);
    // the chat picks "second" up, answers, and ends: the next one goes, still once
    h.chat = { messages: [user("u1", "first")], status: "streaming", error: undefined };
    await m.rerender(view());
    h.chat = { messages: [user("u1", "first")], status: "ready", error: undefined };
    await m.rerender(view());
    await m.rerender(view());
    expect(h.sendMessage.mock.calls.map((c) => c[0].text)).toEqual(["second", "third"]);
    gates.forEach((g) => g());
  });
  it("frees the queue when a send fails, so the next question still goes", async () => {
    h.chat = { messages: [user("u1", "first")], status: "streaming", error: undefined };
    h.sendMessage.mockRejectedValueOnce(new Error("net")).mockResolvedValue(undefined);
    m = await mount(view());
    for (const q of ["second", "third"]) {
      await type(composer(), q);
      await enter(composer());
    }
    h.chat = { messages: [user("u1", "first")], status: "ready", error: undefined };
    await m.rerender(view());
    await settle(30);
    await m.rerender(view());
    expect(h.sendMessage.mock.calls.map((c) => c[0].text)).toEqual(["second", "third"]);
  });
});

describe("answers", () => {
  it("marks the viewport as a busy log while streaming, with no live region on the content", async () => {
    h.chat = { messages: [user("u1", "q")], status: "streaming", error: undefined };
    m = await mount(view());
    const vp = m.container.querySelector('[aria-label="Conversation"]')!;
    expect(vp.getAttribute("role")).toBe("log");
    expect(vp.getAttribute("aria-busy")).toBe("true");
    expect(vp.querySelector("[aria-live]:not([data-slot=ask-thinking])")).toBeNull();
  });
  it("Retry on the error banner clears the stopped note", async () => {
    h.chat = { messages: [user("u1", "q")], status: "streaming", error: undefined };
    m = await mount(view());
    await click(byName("Stop answering"));
    h.chat = { messages: [user("u1", "q")], status: "error", error: new Error("x") };
    await m.rerender(view());
    await click(byName("Retry answer"));
    h.chat = { messages: [user("u1", "q")], status: "ready", error: undefined };
    await m.rerender(view());
    expect(m.container.textContent).not.toContain("Stopped before an answer came.");
  });
  it("a failed first feedback does not undo a later press", async () => {
    h.chat = { messages: [user("u1", "q"), ai("a1", [txt("Answer")])], status: "ready", error: undefined };
    let fail!: (e: Error) => void;
    h.feedback.mockImplementationOnce(() => new Promise((_r, rej) => (fail = rej)));
    m = await mount(<>{view()}<AskToasts /></>);
    await click(byName("Good answer 2"));
    await click(byName("Bad answer 2"));
    fail(new Error("no"));
    await settle();
    expect(byName("Bad answer 2")?.getAttribute("aria-pressed")).toBe("true");
    expect(byName("Good answer 2")?.getAttribute("aria-pressed")).toBe("false");
  });
  it("marks Send for a person, and says nothing of Peaks (Ask is free)", async () => {
    m = await mount(view());
    expect(byName("Send message")?.getAttribute("data-agent-confirm")).toBe("Sends your question to Ask Peakhour");
  });
  it("a confirmed card stays Done after the thread is opened again", async () => {
    const card = { kind: "approve_decision", title: "T", body: "", confirm: { route: "/v1/growth/v2/decisions/d1/approve", method: "POST", minRole: "editor" } };
    h.chat = { messages: [user("u1", "q"), ai("a1", [{ type: "tool-x", toolCallId: "call-9", state: "output-available", output: card }, txt("ok")])], status: "ready", error: undefined };
    m = await mount(view({ threadId: "tc" }));
    await click(byName("Approve decision"));
    expect(h.feedback).toHaveBeenCalledWith("/v1/ask/threads/tc/cards/call-9/confirmed");
    m.unmount();
    m = await mount(view({ threadId: "tc" }));
    expect(m.container.querySelector('[data-slot="action-card"]')?.textContent).toContain("Done");
    expect(m.container.querySelector('[data-slot="action-card"] button')).toBeNull();
  });

  it("shows Retry on an error, which regenerates", async () => {
    h.chat = { messages: [user("u1", "q")], status: "error", error: new Error("x") };
    m = await mount(view());
    expect(m.container.querySelector('[data-slot="ask-error"]')?.textContent).toContain("Nothing was changed");
    await click(byName("Retry answer"));
    expect(h.regenerate).toHaveBeenCalledOnce();
  });
  it("hides the error while another answer streams", async () => {
    h.chat = { messages: [user("u1", "q")], status: "streaming", error: new Error("x") };
    m = await mount(view());
    expect(m.container.querySelector('[data-slot="ask-error"]')).toBeNull();
  });
  it("regenerates the last answer, and asks a follow-up chip's question", async () => {
    h.chat = { messages: [user("u1", "q"), ai("a1", [{ type: "tool-followups", state: "output-available", output: { label: "Suggesting what to ask next", followups: ["And Kochi?"] } }, txt("Answer")])], status: "ready", error: undefined };
    m = await mount(view());
    await click(byName("Regenerate answer"));
    expect(h.regenerate).toHaveBeenCalledOnce();
    await click(byName("And Kochi?"));
    expect(h.sendMessage).toHaveBeenCalledWith({ text: "And Kochi?" }, { body: { usePage: true } });
  });
  it("sends thumbs feedback to the thread route, shows it, and takes it back with a toast when the api refuses", async () => {
    h.chat = { messages: [user("u1", "q"), ai("a1", [txt("Answer")])], status: "ready", error: undefined };
    m = await mount(<>{view()}<AskToasts /></>);
    await click(byName("Good answer 2"));
    expect(h.feedback).toHaveBeenCalledWith("/v1/ask/threads/t1/feedback", { messageId: "a1", value: "up" });
    expect(byName("Good answer 2")?.getAttribute("aria-pressed")).toBe("true");
    h.feedback.mockRejectedValueOnce(new Error("no"));
    await click(byName("Bad answer 2"));
    expect(byName("Bad answer 2")?.getAttribute("aria-pressed")).toBe("false");
    expect(byName("Good answer 2")?.getAttribute("aria-pressed")).toBe("true");
    expect(document.body.textContent).toContain("Your feedback was not saved");
  });
  it("shows feedback a saved message already carries", async () => {
    // The shape of GET /v1/ask/threads/:id (api README 1.4): the mark sits on the message itself, next to `parts`, not in `metadata`.
    const apiThread = {
      threadId: "t1",
      title: "Sales",
      businessId: "b1",
      lastPageContext: null,
      confirmedCards: [],
      messages: [
        { id: "u1", role: "user", parts: [{ type: "text", text: "q" }] },
        { id: "a1", role: "assistant", parts: [{ type: "text", text: "Answer" }], feedback: "down" },
        { id: "u2", role: "user", parts: [{ type: "text", text: "q2" }] },
        { id: "a2", role: "assistant", parts: [{ type: "text", text: "Answer 2" }] },
      ],
    };
    h.chat = { messages: apiThread.messages, status: "ready", error: undefined };
    m = await mount(view());
    expect(byName("Bad answer 2")?.getAttribute("aria-pressed")).toBe("true");
    expect(byName("Good answer 2")?.getAttribute("aria-pressed")).toBe("false");
    expect(byName("Bad answer 4")?.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("agent-ready", () => {
  it("every control is found by an agent with a unique name, and the composer can be filled", async () => {
    h.chat = { messages: [user("u1", "q"), ai("a1", [txt("One")]), user("u2", "q2"), ai("a2", [{ type: "tool-x", state: "output-available", output: { label: "L", source: { label: "S", href: "/a" } } }, txt("Two")])], status: "ready", error: undefined };
    const agent = createAgent();
    m = await mount(view());
    const entries = agent.snapshot().filter((e) => !e.offPage && e.component !== "more");
    const labels = entries.map((e) => e.label);
    for (const e of entries) expect(e.label, `${e.component} ${e.ref} has no name`).toBeTruthy();
    expect(new Set(labels).size, `duplicate names: ${labels.join(" | ")}`).toBe(labels.length);
    for (const want of ["Ask Peakhour", "Send message", "Copy answer 2", "Good answer 4", "Bad answer 4", "Regenerate answer"]) expect(labels, want).toContain(want);
    const res = await agent.act({ steps: [{ ref: "Ask Peakhour", action: "setValue", args: ["Which post earned most?"] }] });
    expect(res.ok, res.error?.message).toBe(true);
    expect(composer().value).toBe("Which post earned most?");
  });
});
