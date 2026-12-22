"use client";

/**
 * Ask Peakhour: the shared conversation surface (message list + composer), used by the docked panel and the full page.
 * Driven by `useAsk` (Vercel AI SDK `useChat`), it renders UIMessage `parts`: tool chips, answer markdown, sources, cards, follow-ups.
 * The composer stays usable while an answer streams: Enter queues the next question (sent when the answer ends), Enter on an empty box
 * stops the answer, and a Stop button does the same.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { askErrorWords, askErrorRetryable } from "@/lib/ask-error";
import type { UIMessage } from "ai";
import { Bot, ChevronDown, Loader2, RotateCcw, Send, Square, X } from "lucide-react";
import { Textarea } from "@ui-sdk/react/textarea";
import { ScrollArea, ScrollAreaContent, ScrollAreaScrollToEnd, ScrollAreaScrollbar, ScrollAreaThumb, ScrollAreaViewport } from "@ui-sdk/react/scroll-area";
import { AskButton } from "@/components/ask/ask-ui";
import { askToast } from "@/components/ask/ask-toast";
import { cn } from "@/lib/utils";
import { useAsk } from "@/hooks/use-ask";
import { useAskExamples, useAskFeedback, useAskLabels, useConfirmedCards } from "@/hooks/use-ask-threads";
import { usePathname } from "next/navigation";
import { routeKeyFromPath } from "@/providers/ask-context-provider";
import { MessageView, type Feedback } from "@/components/ask/ask-message";
import { answeredParts, type AnswerMeta } from "@/lib/api/ask-parts";
import { AREA_EXAMPLES, AREA_NAMES, askAreaOf } from "@/lib/ask-examples";
import { hasContent, restorableMessages } from "@/lib/ask-open-thread";

/** How long a reopened, possibly mid-answer thread waits before it is read once more. */
const ARRIVING_REFETCH_MS = 20_000;

/** The feedback a saved message already carries: the api puts it on the message itself (`{ ...message, feedback }`), not in its metadata. */
function savedFeedback(m: UIMessage): Feedback | null {
  const f = (m as { feedback?: unknown }).feedback;
  return f === "up" || f === "down" ? f : null;
}

export function AskConversation({
  threadId,
  className,
  autoFocus = true,
  initialInput,
  sendInitial = false,
  usePage = true,
  initialMessages,
  reopened,
  onStarted,
}: {
  threadId: string;
  className?: string;
  autoFocus?: boolean;
  /** Seed the composer (e.g. from an "Ask about this" deep-link). */
  initialInput?: string;
  /** Send `initialInput` as the first question on arrival (a question typed on Home or in the header box), so the person does not have to submit it again. */
  sendInitial?: boolean;
  /** The "Using: this page" chip: send the current page as a hint (default), or ask the whole org. */
  usePage?: boolean;
  /** Re-opens a saved thread. */
  initialMessages?: UIMessage[];
  /** A saved thread reopened after a refresh. The api saves a turn only when it ends, so an answer may still be arriving: `arriving` says so, `refetch` reads the thread again. */
  reopened?: { arriving: boolean; refetch: () => Promise<UIMessage[] | undefined>; /** The wait before the second read; about 20 s unless a test shortens it. */ refetchAfterMs?: number };
  /** The first question of this conversation went out (the conversation now exists on the server, so its address can be remembered). */
  onStarted?: () => void;
}) {
  const { messages, setMessages, sendMessage, sendChecked, status, error, stop, regenerate } = useAsk(threadId, { initialMessages });
  const routeKey = routeKeyFromPath(usePathname() ?? "");
  // With the page chip off the question is whole-org, so the examples are the general ones.
  const area = usePage ? askAreaOf(routeKey) : "home";
  // The api serves the page's example questions and what this member's role and plan let Ask read; the local lists only cover the wait and a failed read.
  const served = useAskExamples(usePage ? routeKey : "dashboard").data;
  const examples = served?.questions?.length ? served.questions : AREA_EXAMPLES[area];
  const labels = useAskLabels().data?.labels;
  const sendFeedback = useAskFeedback().mutateAsync;
  const [input, setInput] = useState(initialInput ?? "");
  const [queue, setQueue] = useState<string[]>([]);
  const [stopped, setStopped] = useState(false);
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = status === "submitted" || status === "streaming";
  // Sending anything puts the view back on the end and makes it follow again (stickToEnd lets go once the person scrolls up, and nothing else takes it back). The
  // "Jump to the latest message" control does exactly that (it also honours reduced motion), so a send presses it. (A ScrollArea `controller` does the same, but made
  // every render of the thread several times slower in the render-count test, so it is not used.)
  const jumpRef = useRef<HTMLButtonElement>(null);
  const followEnd = useCallback(() => jumpRef.current?.click(), []);
  // How many messages the thread was opened with: a reopened thread whose last message is the question has no answer yet (the reply failed or was cut off).
  const openedWith = useRef(initialMessages?.length ?? 0);
  // A reopened thread may be mid-answer on the server: say so, read it again once after about 20 s (a longer transcript replaces the old one while nothing has been sent
  // here), and read it again on the next send so the saved copy is fresh.
  const [arrived, setArrived] = useState(false);
  const sentHere = useRef(false);
  const reopenedRef = useRef(reopened);
  // Held in a ref: a caller that passes a new function each render must not make `send` (and the memoised messages that get it) change on every token.
  const startedRef = useRef(onStarted);
  useEffect(() => {
    reopenedRef.current = reopened;
    startedRef.current = onStarted;
  });
  const readAgain = useCallback(() => {
    sentHere.current = true;
    void reopenedRef.current?.refetch().catch(() => undefined);
  }, []);
  const arrivingNow = Boolean(reopened?.arriving);
  const refetchAfterMs = reopened?.refetchAfterMs ?? ARRIVING_REFETCH_MS;
  useEffect(() => {
    if (!arrivingNow) return;
    const t = setTimeout(() => {
      void reopenedRef.current?.refetch().then((fresh) => {
        if (!fresh || sentHere.current) return;
        if (fresh.length > (openedWith.current ?? 0)) {
          openedWith.current = fresh.length;
          setMessages?.(restorableMessages(fresh));
        }
        setArrived(true);
      }).catch(() => undefined);
    }, refetchAfterMs);
    return () => clearTimeout(t);
  }, [arrivingNow, refetchAfterMs, setMessages]);

  // True from the moment a queued question is handed to the chat until the chat is busy with it (or the send failed), so the effect below
  // cannot hand over a second one in the gap before `status` changes.
  const inflight = useRef(false);
  const [retry, setRetry] = useState(0);

  // Stable between renders, so the memoised messages (which get it as `onAsk`) do not redraw on every token.
  const send = useCallback(
    (text: string) => {
      setStopped(false);
      followEnd();
      startedRef.current?.();
      readAgain();
      void Promise.resolve(sendMessage({ text }, { body: { usePage } })).catch(() => {
        inflight.current = false;
        setRetry((n) => n + 1);
      });
    },
    [sendMessage, usePage, followEnd, readAgain],
  );

  // A question typed elsewhere is sent once, as the conversation opens (the ref keeps a StrictMode double mount from asking twice).
  const sentInitial = useRef(false);
  useEffect(() => {
    if (!sendInitial || sentInitial.current || initialMessages?.length) return;
    const text = initialInput?.trim();
    if (!text) return;
    sentInitial.current = true;
    setInput("");
    send(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(() => inputRef.current?.focus(), 80);
    return () => clearTimeout(t);
  }, [autoFocus]);

  // The next queued question goes when the answer ends, whether it finished, failed or was stopped.
  useEffect(() => {
    if (busy) {
      inflight.current = false;
      return;
    }
    if (inflight.current || queue.length === 0) return;
    const [next, ...rest] = queue;
    inflight.current = true;
    setQueue(rest);
    send(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, queue, retry]);

  function handleStop() {
    setStopped(true);
    void stop();
  }

  function handleSend() {
    const text = input.trim();
    if (!text) {
      if (busy) handleStop();
      return;
    }
    setInput("");
    if (busy) setQueue((q) => [...q, text]);
    else send(text);
  }

  const feedbackRef = useRef(feedback);
  useEffect(() => {
    feedbackRef.current = feedback;
  });
  const { ids: confirmedCards, mark: markConfirmed, markPart, answeredBy } = useConfirmedCards(threadId);
  // Same identity while its entries are the same, so the memoised messages are not drawn again on every streamed token.
  const answeredNow = answeredParts(confirmedCards, messages);
  const answeredRef = useRef(answeredNow);
  if (answeredRef.current.size !== answeredNow.size || [...answeredNow].some(([k, v]) => answeredRef.current.get(k) !== v)) answeredRef.current = answeredNow;
  const answered = answeredRef.current;
  // A choice or form: the reply is the next message, in words, with the structured answer in its metadata; the part is read-only from then on (the reply is in the thread, so a reload shows it too).
  const onAnswer = useCallback(
    (text: string, meta: AnswerMeta, key: string) => {
      setStopped(false);
      followEnd();
      startedRef.current?.();
      // The api remembers the answer (a reload shows it read-only) only once the send went through: a failed send leaves the part open to answer again.
      void sendChecked({ text, metadata: meta }, { body: { usePage } }).then((sent) => {
        if (sent) markPart(key);
        else setRetry((n) => n + 1);
      });
    },
    [sendChecked, usePage, markPart, followEnd],
  );

  const onFeedback = useCallback(
    async (messageId: string, value: Feedback) => {
      const before = feedbackRef.current[messageId];
      if (before === value) return;
      setFeedback((f) => ({ ...f, [messageId]: value }));
      try {
        await sendFeedback({ threadId, messageId, value });
      } catch {
        askToast("Your feedback was not saved", "Please try again.");
        // Only take it back if it is still the value that failed: a later press must not be undone by an earlier failure.
        setFeedback((f) => {
          if (f[messageId] !== value) return f;
          const next = { ...f };
          if (before) next[messageId] = before;
          else delete next[messageId];
          return next;
        });
      }
    },
    [threadId, sendFeedback],
  );
  const onRetry = useCallback(() => {
    setStopped(false);
    followEnd();
    void regenerate();
  }, [regenerate, followEnd]);

  // What is drawn: a reply that failed or was stopped before any text leaves an empty assistant message, which is not drawn. Ordinals, "last" and "the question has no
  // answer" all count over the drawn messages, so a stopped question keeps its Stopped note and Retry.
  const drawn = messages.filter((m, i) => hasContent(m) || (busy && i === messages.length - 1));
  const lastIndex = drawn.length - 1;
  const lastIsUser = drawn[lastIndex]?.role === "user";
  // Shown until the second read has landed, and only while nothing has been sent here and no answer is on screen.
  const arriving = arrivingNow && !arrived && !busy && messages.length === openedWith.current;
  const interrupted = lastIsUser && !busy && !error && !stopped && messages.length === openedWith.current && openedWith.current > 0;

  return (
    <div className={cn("flex flex-col", className)}>
      <ScrollArea stickToEnd className="relative min-h-0 flex-1">
        <ScrollAreaViewport role="log" aria-label="Conversation" aria-busy={busy} className="h-full overflow-y-auto">
          <ScrollAreaContent className="space-y-3 px-4 py-3">
        {messages.length === 0 && !busy && (
          <div data-slot="ask-empty" className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <Bot className="size-8 opacity-30" aria-hidden />
            <p className="mt-1 text-micro font-medium uppercase tracking-wide">{AREA_NAMES[area]}: try asking</p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {examples.slice(0, 4).map((q) => (
                <AskButton
                  key={q}
                  size="xs"
                  className="h-auto rounded-full px-3 py-1 text-xs font-normal whitespace-normal"
                  onClick={() => send(q)}
                >
                  {q}
                </AskButton>
              ))}
            </div>
          </div>
        )}

        {drawn.map((m, i) => (
          <MessageView
            key={m.id}
            ordinal={i + 1}
            message={m}
            isLast={i === lastIndex}
            busy={busy && i === lastIndex}
            threadBusy={busy}
            stopped={stopped && i === lastIndex}
            feedback={feedback[m.id] ?? savedFeedback(m)}
            onFeedback={onFeedback}
            onRetry={onRetry}
            onAsk={send}
            labels={labels}
            confirmedCards={confirmedCards}
            onCardConfirmed={markConfirmed}
            answered={answered}
            answeredBy={answeredBy}
            onAnswer={onAnswer}
            onPartAnswered={markPart}
          />
        ))}

        {status === "submitted" && (
          <div data-slot="ask-thinking" aria-live="polite" aria-label="Ask Peakhour is thinking" className="flex items-center gap-2 text-muted-foreground">
            <div className="flex size-6 items-center justify-center rounded-full bg-primary/10">
              <Bot className="size-3 text-primary" aria-hidden />
            </div>
            <div className="flex gap-1">
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/50 [animation-delay:0ms]" />
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/50 [animation-delay:150ms]" />
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/50 [animation-delay:300ms]" />
            </div>
          </div>
        )}

        {stopped && !busy && lastIsUser && (
          <div className="flex items-center gap-2">
            <span data-slot="stopped" className="px-1 text-micro text-muted-foreground">
              Stopped before an answer came.
            </span>
            <AskButton size="xs" onClick={onRetry}>
              <RotateCcw className="size-3" aria-hidden /> Retry answer
            </AskButton>
          </div>
        )}
        {arriving && (
          <p data-slot="ask-arriving" aria-live="polite" className="px-1 text-micro text-muted-foreground">
            An answer may still be arriving.
          </p>
        )}

        {interrupted && (
          <div data-slot="ask-unanswered" className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <span className="flex-1">This question has no answer yet.</span>
            <AskButton size="xs" onClick={onRetry}>
              <RotateCcw className="size-3" aria-hidden /> Retry answer
            </AskButton>
          </div>
        )}

        {error && !busy && (
          <div data-slot="ask-error" aria-live="assertive" className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning-on-tint">
            <span className="flex-1">{askErrorWords(error)}</span>
            {askErrorRetryable(error) && (
              <AskButton size="xs" onClick={onRetry}>
                <RotateCcw className="size-3" aria-hidden /> Retry answer
              </AskButton>
            )}
          </div>
        )}
          </ScrollAreaContent>
        </ScrollAreaViewport>
        <ScrollAreaScrollbar orientation="vertical" className="w-2 p-0.5">
          <ScrollAreaThumb className="rounded-full bg-border" />
        </ScrollAreaScrollbar>
        <ScrollAreaScrollToEnd ref={jumpRef} aria-label="Jump to the latest message" className="absolute bottom-2 left-1/2 hidden size-8 -translate-x-1/2 items-center justify-center rounded-full border bg-background shadow data-visible:flex">
          <ChevronDown className="size-4" aria-hidden />
        </ScrollAreaScrollToEnd>
      </ScrollArea>

      <div className="border-t p-3">
        {queue.length > 0 && (
          <ul data-slot="ask-queue" aria-label="Queued questions" className="mb-2 flex flex-wrap gap-1.5">
            {queue.map((q, i) => (
              <li key={`${q}:${i}`} className="inline-flex max-w-full items-center gap-1 rounded-full border bg-muted/50 py-0.5 pl-2.5 pr-1 text-xs text-muted-foreground">
                <span className="truncate">Next: {q}</span>
                <AskButton variant="ghost" size="icon-sm" className="size-5 rounded-full" aria-label={`Remove queued question: ${q}`} onClick={() => setQueue((all) => all.filter((_, j) => j !== i))}>
                  <X className="size-3" aria-hidden />
                </AskButton>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-2">
          <Textarea
            ref={inputRef}
            value={input}
            onValueChange={setInput}
            submitShortcut="enter"
            onSubmit={handleSend}
            placeholder={busy ? "Type your next question. Enter queues it…" : "Ask anything about your business…"}
            aria-label="Ask Peakhour"
            rows={1}
            className="max-h-30 min-h-9 flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
          />
          {busy && (
            <AskButton size="icon" aria-label="Stop answering" title="Stop" onClick={handleStop}>
              <Square className="size-3.5 fill-current" aria-hidden />
            </AskButton>
          )}
          <AskButton variant="primary" size="icon" aria-label={busy ? "Queue question" : "Send message"} data-agent-confirm="Sends your question to Ask Peakhour" onClick={handleSend} disabled={!input.trim()}>
            {status === "submitted" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
          </AskButton>
        </div>
        <p className="mt-1.5 px-1 text-micro text-muted-foreground">
          Ask Peakhour answers only from your connected data. It won&apos;t make numbers up.
        </p>
      </div>
    </div>
  );
}
