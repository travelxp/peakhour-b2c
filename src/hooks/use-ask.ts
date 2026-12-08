"use client";

/**
 * Ask Peakhour — streaming chat hook.
 *
 * Thin wrapper over the Vercel AI SDK `useChat` pointed at the Hono `/v1/ask` route. Sends cookies (`credentials: "include"`) + the `X-CSRF-Token` header the
 * API's csrfGuard requires, and injects the latest page context into each turn's body so the server activates the right engines.
 *
 * ACTING ON THE PAGE (K10). When the model calls `snapshot`, `act` or `query`, the call runs here, on the page, through the ui-sdk bridge (`@/lib/page-agent`); the
 * result goes back to the stream and the model carries on. That follow-up request is the same question answered one step further, so it carries the same
 * Idempotency-Key as the turn's first request. The api does NOT spend the key on Ask (`idempotentCharge({ spendOnDone: false })`): the turn and each follow-up
 * is a real model call and is charged under its own id; the key only stops a concurrent duplicate of the request that is still running. So the key does not make
 * the follow-ups free or refuse them (that was the bug); it is not "one question, one charge". The "this page" chip off means no page tools at all (`pageAgent: false`).
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { API_BASE_URL, getCsrfToken, newActionKey } from "@/lib/api";
import { useAskContext } from "@/providers/ask-context-provider";
import { useAuth } from "@/providers/auth-provider";
import { isPageTool, PAGE_TOOL_LABEL } from "@/lib/page-tools";
import { pendingConfirms, resetConfirms, subscribeConfirms } from "@/lib/page-agent-confirm";

/** The page context sent when the "this page" chip is off: the whole org, no page hint. */
export const WHOLE_ORG_CONTEXT = { routeKey: "dashboard" } as const;

/** Page tool rounds one question may take (a snapshot, an act, a check). Past it the turn stays as it is. */
export const MAX_PAGE_TOOL_ROUNDS = 6;

type PartLike = { type: string; state?: string; toolName?: string };
const toolNameOfPart = (p: PartLike): string | null => (p.type === "dynamic-tool" ? (p.toolName ?? null) : p.type.startsWith("tool-") ? p.type.slice(5) : null);
/** Whether a `ui` tool output holds a part that waits for the person (the api's `outputWaitsForPerson`). */
const uiWaitsForPerson = (output: unknown): boolean => {
  const parts = (output as { parts?: Array<{ type?: string }> } | null)?.parts;
  return Array.isArray(parts) && parts.some((p) => p.type === "choice" || p.type === "form" || p.type === "setting_editor");
};
const settled = (p: PartLike) => p.state === "output-available" || p.state === "output-error";

/**
 * Whether the browser's answers to the model's page tool calls are complete, so the follow-up request goes now: the last step of the last assistant message called a
 * page tool, and every tool of that step has its result. The SDK's own `lastAssistantMessageIsCompleteWithToolCalls` is not used: it is also true after a step whose tools
 * ran on the server (every Ask turn ends with `followups`), which would send the question again and again.
 */
export function pageToolsAnswered(messages: readonly UIMessage[]): boolean {
  const last = messages[messages.length - 1];
  if (last?.role !== "assistant") return false;
  const parts = last.parts as PartLike[];
  const from = parts.map((p) => p.type).lastIndexOf("step-start") + 1;
  const tools = parts.slice(from).filter((p) => toolNameOfPart(p) !== null);
  if (tools.length === 0 || !tools.every(settled)) return false;
  if (!tools.some((p) => isPageTool(toolNameOfPart(p) ?? ""))) return false;
  // A step that both acted on the page and asked the person something (a `ui` choice, form or setting editor) ends the turn at the question: the page call still gets
  // its output, but no follow-up goes, so the model does not talk over the question. The person's answer is the next request.
  if (tools.some((p) => toolNameOfPart(p) === "ui" && uiWaitsForPerson((p as { output?: unknown }).output))) return false;
  const rounds = parts.filter((p) => isPageTool(toolNameOfPart(p) ?? "")).length;
  return rounds <= MAX_PAGE_TOOL_ROUNDS;
}

const DUPLICATE = /DUPLICATE_REQUEST|already running/i;
/** Waits before each retry of a follow-up the server's duplicate guard refused (it holds its lock until the first request's stream has ended). About 10 s in all. */
const RETRY_DELAYS_MS = [500, 1000, 2000, 3000, 4000] as const;

/** The last message is the assistant's and its last step called a page tool that has no result yet: the page is still working on it. */
export function pageToolPending(messages: readonly UIMessage[]): boolean {
  const last = messages[messages.length - 1];
  if (last?.role !== "assistant") return false;
  const parts = last.parts as PartLike[];
  const from = parts.map((p) => p.type).lastIndexOf("step-start") + 1;
  return parts.slice(from).some((p) => isPageTool(toolNameOfPart(p) ?? "") && !settled(p));
}

/**
 * What one question remembers between its requests: the business it was asked on, the key its charge goes under, the wait that Stop ends, and how often the
 * follow-up has been retried. A plain object, mutated only here.
 *
 * A question ENDS when the person presses Stop, switches business, or starts another question: its wait for the person is answered no, any dialog it opened is
 * closed (so a later Allow can never act on the other business's page), and nothing it still has running adds a tool output or sends a follow-up.
 */
class AskTurn {
  openNow: string | undefined;
  askedOn: string | undefined;
  key: Record<string, string> = {};
  abort = new AbortController();
  retries = 0;
  /** Which question this is: a page call belongs to the one that made it, and a later question never takes its answer. */
  id = 0;
  /** Page tool calls this question has made, counted as they arrive (not from the messages, which lag a render). */
  rounds = 0;
  /** Counts one page tool call and returns how many this question has made. */
  countRound(): number {
    return ++this.rounds;
  }
  open(business: string | undefined) {
    if (this.openNow !== undefined && business !== this.openNow) this.end();
    this.openNow = business;
  }
  end() {
    this.abort.abort();
    resetConfirms();
  }
  /** True once the question is over, or the business open now is not the one it was asked on. */
  ended(): boolean {
    return this.abort.signal.aborted || this.askedOn !== this.openNow;
  }
  /** The wait before the next try of the follow-up, or null when it has been tried enough. */
  retryDelay(): number | null {
    return RETRY_DELAYS_MS[this.retries++] ?? null;
  }
  begin() {
    this.end();
    this.key = newActionKey();
    this.askedOn = this.openNow;
    this.retries = 0;
    this.rounds = 0;
    this.id++;
    this.abort = new AbortController();
  }
}

/**
 * `initialMessages` re-opens a saved thread. The "Using: this page" chip is sent with each message as `body.usePage`: on (default), the page
 * the member is on goes along as a hint; off, the question is whole-org.
 */
export function useAsk(threadId: string, opts: { initialMessages?: UIMessage[] } = {}) {
  const { getPageContext } = useAskContext();
  const businessId = useAuth().business?._id;
  const [turn] = useState(() => new AskTurn());
  useEffect(() => {
    turn.open(businessId);
  }, [turn, businessId]);
  const chatRef = useRef<ReturnType<typeof useChat> | null>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: `${API_BASE_URL}/v1/ask`,
        credentials: "include",
        // csrfGuard rejects non-GET without this header; fetched from the shared
        // cached token (same one ApiClient uses).
        headers: async () => {
          const token = await getCsrfToken();
          const h: Record<string, string> = {};
          if (token) h["X-CSRF-Token"] = token;
          return h;
        },
        // Shape the request body to the /v1/ask contract: the client thread id,
        // the UIMessage[] transcript, and the current page context.
        prepareSendMessagesRequest: ({ messages, id, body, headers, trigger }) => {
          // A new question (or a retry of an answer) is a new action; the follow-up that carries a page tool's result is the same one.
          if (messages[messages.length - 1]?.role !== "assistant" || trigger === "regenerate-message") turn.begin();
          const usePage = (body as { usePage?: boolean } | undefined)?.usePage !== false;
          return {
            // `usePage` rides on each send (see AskConversation), so toggling the chip needs no new transport.
            body: { id, messages, context: usePage ? getPageContext() : WHOLE_ORG_CONTEXT, pageAgent: usePage },
            headers: { ...(headers as Record<string, string> | undefined), ...turn.key },
          };
        },
      }),
    [getPageContext, turn],
  );

  // The SDK's `sendMessage` never rejects on a request error: it sets status "error" and RESOLVES. `onError` runs before that resolution, so a flag it sets is already true when the await returns.
  const failed = useRef(false);
  const chat = useChat({
    id: threadId,
    transport,
    ...(opts.initialMessages ? { messages: opts.initialMessages } : {}),
    sendAutomaticallyWhen: ({ messages }) => !turn.ended() && pageToolsAnswered(messages),
    onToolCall: ({ toolCall }) => {
      if (!isPageTool(toolCall.toolName)) return;
      const tool = toolCall.toolName;
      const callTurn = turn.id;
      if (turn.ended()) return;
      // Past the cap nothing is run (the server stops the question at the same number), but the call is answered with an error, so its part settles and the chat is not
      // left reading busy for a result that will never come.
      if (turn.countRound() > MAX_PAGE_TOOL_ROUNDS) {
        const output = { label: PAGE_TOOL_LABEL[tool], ok: false, error: "This question has used all the steps it may take on the page." };
        chatRef.current?.addToolOutput({ tool, toolCallId: toolCall.toolCallId, output } as never);
        return;
      }
      // Not awaited: the SDK holds the stream while this returns, and the result is added when the page has answered. A question that ended meanwhile (Stop, another
      // business, a new question) gets no output and so no follow-up.
      // The bridge is loaded here, not at the top of the file: the dashboard layout already fetches it after first paint, so by the time a tool call arrives it is cached.
      void import("@/lib/page-agent").then((m) => m.runPageTool(tool, toolCall.input, { askedOn: turn.askedOn, openNow: turn.openNow, signal: turn.abort.signal }))
        .catch(() => ({ label: PAGE_TOOL_LABEL[tool], ok: false, error: "This page could not be read just now." }))
        .then((output) => {
        if (turn.ended() || turn.id !== callTurn) return;
        chatRef.current?.addToolOutput({ tool, toolCallId: toolCall.toolCallId, output } as never);
      });
    },
    onError: (err) => {
      failed.current = true;
      // The follow-up can land a moment before the first request's duplicate guard is released: try again, a few times, with a growing wait.
      if (turn.ended() || !DUPLICATE.test(err.message) || !pageToolsAnswered(chatRef.current?.messages ?? [])) return;
      const wait = turn.retryDelay();
      if (wait === null) return;
      setTimeout(() => {
        if (!turn.ended()) void chatRef.current?.sendMessage();
      }, wait);
    },
  });
  useEffect(() => {
    chatRef.current = chat;
  });

  // Stop ends the turn's wait for the person too (a question the page agent put to them is answered no).
  const stop = useCallback(() => {
    turn.end();
    return chatRef.current?.stop();
  }, [turn]);

  // The page is still working (a tool running, a question for the person open, its result about to go back) while the chat itself reads "ready": count it as busy, so
  // a question queued meanwhile waits for it instead of starting a second one.
  const confirms = useSyncExternalStore(subscribeConfirms, pendingConfirms, pendingConfirms);
  const working = !turn.ended() && (pageToolPending(chat.messages) || pageToolsAnswered(chat.messages) || confirms.length > 0);
  const { sendMessage } = chat;
  /** Sends and says whether the request really went through (false on a request error or a failed stream). Never rejects. */
  const sendChecked = useCallback(
    async (...args: Parameters<typeof sendMessage>): Promise<boolean> => {
      failed.current = false;
      try {
        await sendMessage(...args);
      } catch {
        return false;
      }
      return !failed.current;
    },
    [sendMessage],
  );
  return { ...chat, status: chat.status === "ready" && working ? ("streaming" as const) : chat.status, stop, sendChecked };
}
