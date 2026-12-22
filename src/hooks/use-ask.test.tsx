// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { UIMessage } from "ai";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  business: "b1" as string | undefined,
  keys: 0,
  ran: [] as Array<{ tool: string; input: unknown; askedOn?: string; openNow?: string; signal?: AbortSignal }>,
  output: { label: "Changed this page", ok: true } as Record<string, unknown>,
  requests: [] as Array<{ headers: Record<string, string>; body: { messages: UIMessage[]; context: { routeKey: string }; pageAgent: boolean } }>,
  replies: [] as string[],
  /** When set, the page tool does not answer until this resolves. */
  hold: undefined as Promise<void> | undefined,
}));
vi.mock("@/lib/api", () => ({ API_BASE_URL: "http://api.test", getCsrfToken: async () => "csrf", newActionKey: () => ({ "Idempotency-Key": `click-${++h.keys}` }) }));
vi.mock("@/providers/ask-context-provider", () => ({ useAskContext: () => ({ getPageContext: () => ({ routeKey: "growth.campaigns.new.plan", path: "/dashboard/growth/campaigns/new/plan" }) }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: h.business ? { _id: h.business } : null }) }));
vi.mock("@/lib/page-agent", () => ({
  isPageTool: (n: string) => ["snapshot", "act", "query"].includes(n),
  PAGE_TOOL_LABEL: { snapshot: "Looked at this page", act: "Changed this page", query: "Found something on this page" },
  runPageTool: async (tool: string, input: unknown, run: { askedOn?: string; openNow?: string; signal?: AbortSignal }) => { h.ran.push({ tool, input, ...run }); await h.hold; return h.output; },
}));

const { useAsk, pageToolsAnswered, pageToolPending, MAX_PAGE_TOOL_ROUNDS } = await import("./use-ask");
const { askThePerson, pendingConfirms, resetConfirms } = await import("@/lib/page-agent-confirm");

const sse = (chunks: unknown[]) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
const toolTurn = (id: string, tool: string, input: unknown) => sse([{ type: "start", messageId: "a1" }, { type: "start-step" }, { type: "tool-input-start", toolCallId: id, toolName: tool }, { type: "tool-input-available", toolCallId: id, toolName: tool, input }, { type: "finish-step" }, { type: "finish" }]);
const textTurn = (t: string) => sse([{ type: "start", messageId: "a1" }, { type: "start-step" }, { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: t }, { type: "text-end", id: "t" }, { type: "finish-step" }, { type: "finish" }]);

beforeEach(() => {
  h.business = "b1"; h.keys = 0; h.ran = []; h.requests = []; h.replies = []; h.output = { label: "Changed this page", ok: true }; h.hold = undefined;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    h.requests.push({ headers: Object.fromEntries(new Headers(init.headers).entries()), body: JSON.parse(String(init.body)) });
    const next = h.replies.shift() ?? textTurn("ok");
    return new Response(next, { status: 200, headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" } });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); resetConfirms(); });

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = undefined; host = undefined; });

let chat: ReturnType<typeof useAsk>;
const grab = (c: ReturnType<typeof useAsk>) => { chat = c; };
function Probe() {
  const c = useAsk("t1");
  React.useEffect(() => grab(c));
  return null;
}
async function mount() {
  host = document.createElement("div");
  root = createRoot(host);
  await act(async () => { root!.render(<Probe />); });
}
const idle = async () => { for (let i = 0; i < 40; i++) await act(async () => { await new Promise((r) => setTimeout(r, 25)); }); };
const send = (text: string, usePage = true) => act(async () => { void chat.sendMessage({ text }, { body: { usePage } }); });

describe("a question that makes the model act on the page", () => {
  it("runs the tool on the page, sends the result back, and charges the turn once", async () => {
    await mount();
    h.replies = [toolTurn("c1", "act", { steps: [{ ref: "Total budget", action: "setValue", args: [30000] }] }), textTurn("Set the budget.")];
    await send("Set the budget to 30000");
    await idle();
    expect(h.ran).toHaveLength(1);
    expect(h.ran[0]).toMatchObject({ tool: "act", input: { steps: [{ ref: "Total budget", action: "setValue", args: [30000] }] }, askedOn: "b1", openNow: "b1" });
    expect(h.requests).toHaveLength(2);
    // the follow-up carries the browser's result, and the same key as the question: one question, one charge
    const followUp = h.requests[1]!.body.messages.at(-1)!;
    expect(followUp.role).toBe("assistant");
    expect(JSON.stringify(followUp.parts)).toContain("\"output\":{\"label\":\"Changed this page\",\"ok\":true}");
    expect(h.requests[0]!.headers["idempotency-key"]).toBe("click-1");
    expect(h.requests[1]!.headers["idempotency-key"]).toBe("click-1");
    expect(h.requests[1]!.headers["x-csrf-token"]).toBe("csrf");
    expect(h.requests.every((r) => r.body.pageAgent === true && r.body.context.routeKey === "growth.campaigns.new.plan")).toBe(true);
    expect(chat.messages.at(-1)!.parts.some((p) => p.type === "text" && p.text === "Set the budget.")).toBe(true);
  });

  it("a second question is a new action, with its own key", async () => {
    await mount();
    await send("how many orders");
    await idle();
    await send("and last week");
    await idle();
    expect(h.requests.map((r) => r.headers["idempotency-key"])).toEqual(["click-1", "click-2"]);
  });

  it("does not send again after a turn whose tools ran on the server", async () => {
    await mount();
    h.replies = [sse([{ type: "start", messageId: "a1" }, { type: "start-step" }, { type: "tool-input-available", toolCallId: "f1", toolName: "followups", input: { questions: ["x"] } }, { type: "tool-output-available", toolCallId: "f1", output: { followups: ["x"] } }, { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: "Done." }, { type: "text-end", id: "t" }, { type: "finish-step" }, { type: "finish" }])];
    await send("how many orders");
    await idle();
    expect(h.requests).toHaveLength(1);
  });

  it("with the page chip off, no page tools are asked for", async () => {
    await mount();
    await send("how many orders", false);
    await idle();
    expect(h.requests[0]!.body.pageAgent).toBe(false);
    expect(h.requests[0]!.body.context.routeKey).toBe("dashboard");
  });

  it("the business changing before the page answers is passed on, so the page is not touched", async () => {
    await mount();
    h.replies = [toolTurn("c1", "act", { steps: [] }), textTurn("ok")];
    await send("set it");
    h.business = "b2";
    await act(async () => { root!.render(<Probe />); });
    await idle();
    expect(h.ran[0]!.askedOn).toBe("b1");
  });
});

describe("Stop", () => {
  it("ends the wait for the person on the page tool, and the stream", async () => {
    await mount();
    h.replies = [toolTurn("c1", "act", { steps: [] })];
    await send("set it");
    await idle();
    const signal = h.ran[0]!.signal!;
    expect(signal.aborted).toBe(false);
    await act(async () => { void chat.stop(); });
    expect(signal.aborted).toBe(true);
  });
});

const holdTool = () => { let release = () => {}; h.hold = new Promise<void>((r) => { release = r; }); return release; };
const switchTo = async (b: string) => { h.business = b; await act(async () => { root!.render(<Probe />); }); };
const toolOutputs = () => JSON.stringify(chat.messages.flatMap((m) => m.parts)).includes("output-available");

describe("a turn ends on Stop or a business switch", () => {
  it("a switch while the page tool runs: the page's late answer adds no output and sends no follow-up", async () => {
    await mount();
    const release = holdTool();
    h.replies = [toolTurn("c1", "act", { steps: [] }), textTurn("ok")];
    await send("set it");
    await idle();
    expect(h.ran).toHaveLength(1);
    await switchTo("b2");
    expect(h.ran[0]!.signal!.aborted).toBe(true);
    release();
    await idle();
    expect(h.requests).toHaveLength(1);
    expect(toolOutputs()).toBe(false);
  });

  it("a switch with the person's confirm open answers it no and closes it, so a later Allow reaches nothing", async () => {
    await mount();
    let answered: boolean | undefined;
    h.replies = [toolTurn("c1", "act", { steps: [] })];
    holdTool();
    await send("set it");
    await idle();
    const asked = askThePerson("Starts the campaign", h.ran[0]!.signal);
    void asked.then((ok) => { answered = ok; });
    expect(pendingConfirms()).toHaveLength(1);
    await switchTo("b2");
    await idle();
    expect(answered).toBe(false);
    expect(pendingConfirms()).toHaveLength(0);
  });

  it("Stop ends the turn: the page's late answer adds no output and sends no follow-up", async () => {
    await mount();
    const release = holdTool();
    h.replies = [toolTurn("c1", "act", { steps: [] }), textTurn("ok")];
    await send("set it");
    await idle();
    await act(async () => { void chat.stop(); });
    expect(h.ran[0]!.signal!.aborted).toBe(true);
    release();
    await idle();
    expect(h.requests).toHaveLength(1);
    expect(toolOutputs()).toBe(false);
  });

  it("a new question ends the old one's wait", async () => {
    await mount();
    holdTool();
    h.replies = [toolTurn("c1", "act", { steps: [] })];
    await send("set it");
    await idle();
    const old = h.ran[0]!.signal!;
    await act(async () => { void chat.stop(); });
    h.hold = undefined;
    await send("how many orders");
    await idle();
    expect(old.aborted).toBe(true);
    expect(h.requests.at(-1)!.headers["idempotency-key"]).toBe("click-2");
  });
});

describe("the page tool cap", () => {
  it("a call past the cap is not run but answered with an error, so the chat does not stay busy", async () => {
    await mount();
    const many = sse([
      { type: "start", messageId: "a1" }, { type: "start-step" },
      ...Array.from({ length: MAX_PAGE_TOOL_ROUNDS + 1 }, (_, i) => ({ type: "tool-input-available", toolCallId: `c${i}`, toolName: "query", input: {} })),
      { type: "finish-step" }, { type: "finish" },
    ]);
    h.replies = [many];
    await send("set it");
    await idle();
    expect(h.ran).toHaveLength(MAX_PAGE_TOOL_ROUNDS);
    expect(JSON.stringify(chat.messages.at(-1)!.parts)).toContain("used all the steps");
    expect(pageToolPending(chat.messages)).toBe(false);
    expect(chat.status).toBe("ready");
    expect(h.requests).toHaveLength(1);
  });
  it("the count restarts with the next question", async () => {
    await mount();
    h.replies = [toolTurn("c1", "act", { steps: [] }), textTurn("ok")];
    await send("set it");
    await idle();
    h.replies = [toolTurn("c2", "act", { steps: [] }), textTurn("ok")];
    await send("set it again");
    await idle();
    expect(h.ran).toHaveLength(2);
  });
});

describe("a late page answer belongs to its own question", () => {
  it("after Stop and a new question, the old call's answer adds nothing and sends nothing", async () => {
    await mount();
    const release = holdTool();
    h.replies = [toolTurn("c1", "act", { steps: [] })];
    await send("set it");
    await idle();
    await act(async () => { void chat.stop(); });
    h.hold = undefined;
    h.replies = [textTurn("fine").replace('"a1"', '"a2"')];
    await send("how many orders");
    await idle();
    const before = h.requests.length;
    release();
    await idle();
    expect(h.requests).toHaveLength(before);
    expect(JSON.stringify(chat.messages)).not.toContain("Changed this page");
  });
});

describe("a page tool, or a question for the person, counts as busy", () => {
  it("the chat reads busy while the page works and ready again when it is done", async () => {
    await mount();
    const release = holdTool();
    h.replies = [toolTurn("c1", "act", { steps: [] }), textTurn("done")];
    await send("set it");
    await idle();
    expect(chat.status).not.toBe("ready");
    release();
    await idle();
    expect(chat.status).toBe("ready");
  });
  it("and while a question for the person is open", async () => {
    await mount();
    holdTool();
    h.replies = [toolTurn("c1", "act", { steps: [] })];
    await send("set it");
    await idle();
    void askThePerson("Starts the campaign", h.ran[0]!.signal);
    await act(async () => { await Promise.resolve(); });
    expect(chat.status).not.toBe("ready");
  });
});

describe("a step that calls a page tool and asks the person a question (the `ui` tool)", () => {
  // THE RULE: `ui` ends the turn at the question. The page tool still runs and gets its output (the part settles, the history stays valid), but no follow-up goes: the
  // person's answer is the next request, so the model never talks over the question.
  const mixed = sse([
    { type: "start", messageId: "a1" }, { type: "start-step" },
    { type: "tool-input-available", toolCallId: "p1", toolName: "act", input: { steps: [] } },
    { type: "tool-input-available", toolCallId: "u1", toolName: "ui", input: { parts: [{ type: "choice" }] } },
    { type: "tool-output-available", toolCallId: "u1", output: { label: "Setting up your answer", parts: [{ type: "choice" }] } },
    { type: "finish-step" }, { type: "finish" },
  ]);
  it("runs the page tool, settles it, sends no follow-up, and the chat is ready for the person's answer", async () => {
    await mount();
    h.replies = [mixed, textTurn("should not be asked for")];
    await send("set the budget and ask me which channel");
    await idle();
    expect(h.ran).toHaveLength(1);
    expect(JSON.stringify(chat.messages.at(-1)!.parts)).toContain("\"toolCallId\":\"p1\"");
    expect(h.requests).toHaveLength(1);
    expect(pageToolPending(chat.messages)).toBe(false);
    expect(chat.status).toBe("ready");
  });
  it("a step with a `ui` part that only shows (a table) does not stop the follow-up", () => {
    const msg = (parts: unknown[]) => ({ id: "m", role: "assistant", parts }) as UIMessage;
    const act = { type: "tool-act", toolCallId: "1", state: "output-available", input: {}, output: {} };
    const table = { type: "tool-ui", toolCallId: "2", state: "output-available", input: {}, output: { parts: [{ type: "table" }] } };
    const choice = { type: "tool-ui", toolCallId: "2", state: "output-available", input: {}, output: { parts: [{ type: "choice" }] } };
    expect(pageToolsAnswered([msg([{ type: "step-start" }, act, table])])).toBe(true);
    expect(pageToolsAnswered([msg([{ type: "step-start" }, act, choice])])).toBe(false);
  });
});

describe("pageToolsAnswered", () => {
  const msg = (parts: unknown[], role: "assistant" | "user" = "assistant") => ({ id: "m", role, parts }) as UIMessage;
  const done = (tool: string, id = "1") => ({ type: `tool-${tool}`, toolCallId: id, state: "output-available", input: {}, output: {} });
  const waiting = (tool: string, id = "1") => ({ type: `tool-${tool}`, toolCallId: id, state: "input-available", input: {} });
  it("is true when the last step's page tools all have their result", () => {
    expect(pageToolsAnswered([msg([{ type: "step-start" }, done("act")])])).toBe(true);
    expect(pageToolsAnswered([msg([{ type: "step-start" }, done("snapshot", "1"), done("query", "2")])])).toBe(true);
  });
  it("waits while any tool of the step has no result", () => {
    expect(pageToolsAnswered([msg([{ type: "step-start" }, done("snapshot", "1"), waiting("act", "2")])])).toBe(false);
  });
  it("is false for a step that only used server tools, a text answer, or a user message", () => {
    expect(pageToolsAnswered([msg([{ type: "step-start" }, done("followups")])])).toBe(false);
    expect(pageToolsAnswered([msg([{ type: "step-start" }, done("act"), { type: "step-start" }, { type: "text", text: "Done" }])])).toBe(false);
    expect(pageToolsAnswered([msg([{ type: "text", text: "x" }], "user")])).toBe(false);
    expect(pageToolsAnswered([])).toBe(false);
  });
  it("stops after too many rounds on one question", () => {
    const parts = Array.from({ length: MAX_PAGE_TOOL_ROUNDS + 1 }, (_, i) => [{ type: "step-start" }, done("act", String(i))]).flat();
    expect(pageToolsAnswered([msg(parts)])).toBe(false);
  });
});
