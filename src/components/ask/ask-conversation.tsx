"use client";

/**
 * Ask Peakhour: the shared conversation surface (message list + composer), used by the docked panel and the full page.
 * Driven by `useAsk` (Vercel AI SDK `useChat`), it renders UIMessage `parts`: tool chips, answer markdown, sources, cards, follow-ups.
 * The composer stays usable while an answer streams: Enter queues the next question (sent when the answer ends), Enter on an empty box
 * stops the answer, and a Stop button does the same.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { UIMessage } from "ai";
import { Bot, Loader2, RotateCcw, Send, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ActionCost } from "@/components/dashboard/action-cost";
import { cn } from "@/lib/utils";
import { useAsk } from "@/hooks/use-ask";
import { usePathname } from "next/navigation";
import { routeKeyFromPath } from "@/providers/ask-context-provider";
import { MessageView, type Feedback } from "@/components/ask/ask-message";
import { askThreadsApi } from "@/lib/api/ask";
import { AREA_NAMES, AREA_READS, askAreaOf, examplesFor } from "@/lib/ask-examples";

/** The feedback a saved message already carries (K0 stores it on the message's metadata). */
function savedFeedback(m: UIMessage): Feedback | null {
  const f = (m.metadata as { feedback?: unknown } | undefined)?.feedback;
  return f === "up" || f === "down" ? f : null;
}

export function AskConversation({
  threadId,
  className,
  autoFocus = true,
  initialInput,
  usePage = true,
  initialMessages,
}: {
  threadId: string;
  className?: string;
  autoFocus?: boolean;
  /** Seed the composer (e.g. from an "Ask about this" deep-link). */
  initialInput?: string;
  /** The "Using: this page" chip: send the current page as a hint (default), or ask the whole org. */
  usePage?: boolean;
  /** Re-opens a saved thread. */
  initialMessages?: UIMessage[];
}) {
  const { messages, sendMessage, status, error, stop, regenerate } = useAsk(threadId, { initialMessages });
  const routeKey = routeKeyFromPath(usePathname() ?? "");
  // With the page chip off the question is whole-org, so the examples are the general ones.
  const area = usePage ? askAreaOf(routeKey) : "home";
  const [input, setInput] = useState(initialInput ?? "");
  const [queue, setQueue] = useState<string[]>([]);
  const [stopped, setStopped] = useState(false);
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const nearBottom = useRef(true);
  const busy = status === "submitted" || status === "streaming";

  const send = useCallback(
    (text: string) => {
      setStopped(false);
      void sendMessage({ text }, { body: { usePage } });
    },
    [sendMessage, usePage],
  );

  // Keep the newest text in view unless the member scrolled up to read.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && nearBottom.current) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(() => inputRef.current?.focus(), 80);
    return () => clearTimeout(t);
  }, [autoFocus]);

  // The next queued question goes when the answer ends, whether it finished, failed or was stopped.
  useEffect(() => {
    if (busy || queue.length === 0) return;
    const [next, ...rest] = queue;
    setQueue(rest);
    send(next);
  }, [busy, queue, send]);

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

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  }

  async function onFeedback(messageId: string, value: Feedback) {
    const before = feedback[messageId];
    if (before === value) return;
    setFeedback((f) => ({ ...f, [messageId]: value }));
    try {
      await askThreadsApi.feedback(threadId, messageId, value);
    } catch {
      setFeedback((f) => {
        const next = { ...f };
        if (before) next[messageId] = before;
        else delete next[messageId];
        return next;
      });
    }
  }

  const lastIndex = messages.length - 1;
  const lastIsUser = messages[lastIndex]?.role === "user";

  return (
    <div className={cn("flex flex-col", className)}>
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label="Conversation"
        onScroll={(e) => {
          const el = e.currentTarget;
          nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex-1 overflow-y-auto px-4 py-3 space-y-3"
      >
        {messages.length === 0 && !busy && (
          <div data-slot="ask-empty" className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <Bot className="size-8 opacity-30" aria-hidden />
            <p className="max-w-xs text-sm">
              {area === "presence"
                ? "Ask about your listings and reviews, or ask for a change. You approve every change before anything is sent."
                : `Ask about your business. Ask Peakhour reads ${AREA_READS[area]}. Answers come from your real data.`}
            </p>
            <p className="max-w-xs text-micro">It never changes anything on its own: you confirm every action.</p>
            <p className="mt-1 text-micro font-medium uppercase tracking-wide">{AREA_NAMES[area]}: try asking</p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {examplesFor(area).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setInput(q);
                    inputRef.current?.focus();
                  }}
                  className="rounded-full border px-3 py-1 text-xs transition-colors hover:bg-muted"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <MessageView
            key={m.id}
            message={m}
            isLast={i === lastIndex}
            busy={busy}
            stopped={stopped}
            feedback={feedback[m.id] ?? savedFeedback(m)}
            onFeedback={onFeedback}
            onRetry={() => {
              setStopped(false);
              void regenerate();
            }}
            onAsk={send}
          />
        ))}

        {status === "submitted" && (
          <div data-slot="ask-thinking" role="status" aria-label="Ask Peakhour is thinking" className="flex items-center gap-2 text-muted-foreground">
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
          <span data-slot="stopped" className="px-1 text-micro text-muted-foreground">
            Stopped before an answer came.
          </span>
        )}

        {error && !busy && (
          <div data-slot="ask-error" role="alert" className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning-on-tint">
            <span className="flex-1">Something went wrong, so this answer is incomplete. Nothing was changed.</span>
            <Button type="button" size="sm" variant="outline" onClick={() => void regenerate()}>
              <RotateCcw className="size-3" aria-hidden /> Retry
            </Button>
          </div>
        )}
      </div>

      <div className="border-t p-3">
        {queue.length > 0 && (
          <ul data-slot="ask-queue" aria-label="Queued questions" className="mb-2 flex flex-wrap gap-1.5">
            {queue.map((q, i) => (
              <li key={`${q}:${i}`} className="inline-flex max-w-full items-center gap-1 rounded-full border bg-muted/50 py-0.5 pl-2.5 pr-1 text-xs text-muted-foreground">
                <span className="truncate">Next: {q}</span>
                <button type="button" aria-label={`Remove queued question: ${q}`} className="rounded-full p-0.5 hover:bg-muted" onClick={() => setQueue((all) => all.filter((_, j) => j !== i))}>
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-2">
          <Textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={busy ? "Type your next question. Enter queues it…" : "Ask anything about your business…"}
            aria-label="Ask Peakhour"
            rows={1}
            className="max-h-30 min-h-9 resize-none text-sm"
          />
          {busy && (
            <Button type="button" size="icon" variant="outline" aria-label="Stop answering" title="Stop" className="size-9 shrink-0" onClick={handleStop}>
              <Square className="size-3.5 fill-current" aria-hidden />
            </Button>
          )}
          <Button size="icon" aria-label={busy ? "Queue question" : "Send message"} className="size-9 shrink-0" onClick={handleSend} disabled={!input.trim()}>
            {status === "submitted" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
          </Button>
        </div>
        <p className="mt-1.5 px-1 text-micro text-muted-foreground">
          Ask Peakhour answers only from your connected data. It won&apos;t make numbers up.
        </p>
        <ActionCost action="ask" className="mt-0.5 block px-1 text-micro" />
      </div>
    </div>
  );
}
