"use client";

/**
 * Ask Peakhour — streaming chat hook.
 *
 * Thin wrapper over the Vercel AI SDK `useChat` pointed at the Hono `/v1/ask`
 * route. Sends cookies (`credentials: "include"`) + the `X-CSRF-Token` header the
 * API's csrfGuard requires, and injects the latest page context into each turn's
 * body so the server activates the right engines.
 */

import { useCallback, useMemo, useRef } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { API_BASE_URL, getCsrfToken } from "@/lib/api";
import { useAskContext } from "@/providers/ask-context-provider";

/** The page context sent when the "this page" chip is off: the whole org, no page hint. */
export const WHOLE_ORG_CONTEXT = { routeKey: "dashboard" } as const;

/**
 * `initialMessages` re-opens a saved thread. The "Using: this page" chip is sent with each message as `body.usePage`: on (default), the page
 * the member is on goes along as a hint; off, the question is whole-org.
 */
export function useAsk(threadId: string, opts: { initialMessages?: UIMessage[] } = {}) {
  const { getPageContext } = useAskContext();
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
        prepareSendMessagesRequest: ({ messages, id, body }) => ({
          // `usePage` rides on each send (see AskConversation), so toggling the chip needs no new transport.
          body: { id, messages, context: (body as { usePage?: boolean } | undefined)?.usePage === false ? WHOLE_ORG_CONTEXT : getPageContext() },
        }),
      }),
    [getPageContext],
  );

  // The SDK's `sendMessage` never rejects on a request error: it sets status "error" and RESOLVES. `onError` runs before that resolution, so a flag it sets is already true when the await returns.
  const failed = useRef(false);
  const chat = useChat({ id: threadId, transport, onError: () => { failed.current = true; }, ...(opts.initialMessages ? { messages: opts.initialMessages } : {}) });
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
  return { ...chat, sendChecked };
}
