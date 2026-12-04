"use client";

/**
 * Ask Peakhour — streaming chat hook.
 *
 * Thin wrapper over the Vercel AI SDK `useChat` pointed at the Hono `/v1/ask`
 * route. Sends cookies (`credentials: "include"`) + the `X-CSRF-Token` header the
 * API's csrfGuard requires, and injects the latest page context into each turn's
 * body so the server activates the right engines.
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { API_BASE_URL, getCsrfToken } from "@/lib/api";
import { useAskContext } from "@/providers/ask-context-provider";

/** The page context sent when the "this page" chip is off: the whole org, no page hint. */
export const WHOLE_ORG_CONTEXT = { routeKey: "dashboard" } as const;

/**
 * `usePage` is the "Using: this page" chip: on, the page the member is on goes along as a hint; off, the question is whole-org.
 * `initialMessages` re-opens a saved thread.
 */
export function useAsk(threadId: string, opts: { usePage?: boolean; initialMessages?: UIMessage[] } = {}) {
  const { getPageContext } = useAskContext();
  const usePageRef = useRef(opts.usePage ?? true);
  const usePage = opts.usePage ?? true;
  useEffect(() => {
    usePageRef.current = usePage;
  }, [usePage]);
  // Read at send time, never during render, so the transport stays one object while the chip is toggled.
  const contextForSend = useCallback(() => (usePageRef.current ? getPageContext() : WHOLE_ORG_CONTEXT), [getPageContext]);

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
        prepareSendMessagesRequest: ({ messages, id }) => ({
          body: { id, messages, context: contextForSend() },
        }),
      }),
    [contextForSend],
  );

  return useChat({ id: threadId, transport, ...(opts.initialMessages ? { messages: opts.initialMessages } : {}) });
}
