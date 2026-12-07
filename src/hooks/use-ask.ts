"use client";

/**
 * Ask Peakhour — streaming chat hook.
 *
 * Thin wrapper over the Vercel AI SDK `useChat` pointed at the Hono `/v1/ask` route. Sends cookies (`credentials: "include"`) + the `X-CSRF-Token` header the
 * API's csrfGuard requires, and injects the latest page context into each turn's body so the server activates the right engines.
 *
 * ACTING ON THE PAGE (K10). When the model calls `snapshot`, `act` or `query`, the call runs here, on the page, through the ui-sdk bridge (`@/lib/page-agent`); the
 * result goes back to the stream and the model carries on. That follow-up request is the same question answered one step further, so it carries the same
 * Idempotency-Key as the turn's first request: one question, one charge. The "this page" chip off means no page tools at all (`pageAgent: false`).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { API_BASE_URL, getCsrfToken, newActionKey } from "@/lib/api";
import { useAskContext } from "@/providers/ask-context-provider";
import { useAuth } from "@/providers/auth-provider";
import { isPageTool, runPageTool } from "@/lib/page-agent";

/** The page context sent when the "this page" chip is off: the whole org, no page hint. */
export const WHOLE_ORG_CONTEXT = { routeKey: "dashboard" } as const;

/** Page tool rounds one question may take (a snapshot, an act, a check). Past it the turn stays as it is. */
export const MAX_PAGE_TOOL_ROUNDS = 6;

type PartLike = { type: string; state?: string; toolName?: string };
const toolNameOfPart = (p: PartLike): string | null => (p.type === "dynamic-tool" ? (p.toolName ?? null) : p.type.startsWith("tool-") ? p.type.slice(5) : null);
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
  const rounds = parts.filter((p) => isPageTool(toolNameOfPart(p) ?? "")).length;
  return rounds <= MAX_PAGE_TOOL_ROUNDS;
}

const DUPLICATE = /DUPLICATE_REQUEST|already running/i;

/**
 * What one question remembers between its requests: the business it was asked on, the key its charge goes under, the wait that Stop ends, and how often the
 * follow-up has been retried. A plain object, mutated only here.
 */
class AskTurn {
  openNow: string | undefined;
  askedOn: string | undefined;
  key: Record<string, string> = {};
  abort = new AbortController();
  retries = 0;
  open(business: string | undefined) {
    this.openNow = business;
  }
  /** Whether the follow-up may be tried again (at most 3 times); counts the try. */
  retry(): boolean {
    return this.retries++ < 3;
  }
  begin() {
    this.key = newActionKey();
    this.askedOn = this.openNow;
    this.retries = 0;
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

  const chat = useChat({
    id: threadId,
    transport,
    ...(opts.initialMessages ? { messages: opts.initialMessages } : {}),
    sendAutomaticallyWhen: ({ messages }) => pageToolsAnswered(messages),
    onToolCall: ({ toolCall }) => {
      if (!isPageTool(toolCall.toolName)) return;
      const tool = toolCall.toolName;
      // Not awaited: the SDK holds the stream while this returns, and the result is added when the page has answered.
      void runPageTool(tool, toolCall.input, { askedOn: turn.askedOn, openNow: turn.openNow, signal: turn.abort.signal }).then((output) =>
        chatRef.current?.addToolOutput({ tool, toolCallId: toolCall.toolCallId, output } as never),
      );
    },
    onError: (err) => {
      // The follow-up can land a moment before the first request's duplicate guard is released: once more, shortly.
      if (!DUPLICATE.test(err.message) || !pageToolsAnswered(chatRef.current?.messages ?? []) || !turn.retry()) return;
      setTimeout(() => void chatRef.current?.sendMessage(), 500);
    },
  });
  useEffect(() => {
    chatRef.current = chat;
  });

  // Stop ends the turn's wait for the person too (a question the page agent put to them is answered no).
  const stop = useCallback(() => {
    turn.abort.abort();
    return chatRef.current?.stop();
  }, [turn]);

  return { ...chat, stop };
}
