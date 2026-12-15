"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/inbox/sdk-button";
import { Textarea } from "@ui-sdk/react/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useWaHandoff } from "@/hooks/use-wa-conversations";
import { useCreateKbEntry } from "@/hooks/use-knowledge-base";
import { actionError } from "@/lib/inbox-customer";
import {
  KB_CONTENT_MAX,
  KB_TITLE_MAX,
  statusErrorMessage,
  teachPayload,
  type ComposerStore,
  type TeachOffer,
  type ThreadGate,
} from "@/lib/wa-inbox-reply";

/**
 * INBOX: the parts of the Inbox's reply area that say who is answering and why a reply box is or is not there. Markup only: what each says
 * is `lib/wa-inbox-reply.ts`'s (`withPersonBanner`, `threadGate`, `teachPayload`), tested there.
 */

/** "With a person since 10:32. Joseph took over, so the assistant stays silent until someone hands it back." */
export function WithPersonBanner({ text }: { text: string }) {
  return (
    <p role="status" data-testid="with-person-banner" className="border-t bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      {text}
    </p>
  );
}

/** "What the shopper needs: Wants a refund for order 1042, the dress arrived torn." Every channel, just above where the team replies. */
export function HandOverNoteLine({ text }: { text: string }) {
  return (
    <p data-testid="handover-note" tabIndex={0} className="max-h-28 overflow-y-auto border-t bg-background px-3 py-2 text-sm wrap-anywhere">
      <span className="font-medium">What the shopper needs:</span> {text}
    </p>
  );
}

/**
 * A visible Take over, next to the composer, on a thread the assistant still holds. ★Typing and sending still takes the thread over (the
 * api does it on the send); this is the same act, one press, for a person who wants the assistant quiet before they have words.
 */
export function TakeOverBar({ threadId, disabled }: { threadId: string; disabled: boolean }) {
  const handoff = useWaHandoff();
  return (
    <div className="flex items-center justify-between gap-2 border-t bg-muted/40 px-3 py-2" data-testid="take-over-bar">
      <p className="text-xs text-muted-foreground">The assistant is answering this chat.</p>
      <Button
        size="xs"
        variant="outline"
        disabled={disabled || handoff.isPending}
        data-agent-confirm="Takes this conversation over, so the assistant stays silent on it until someone hands it back."
        onClick={() =>
          handoff.mutate(threadId, {
            onSuccess: () => toast.success("You took over. The assistant stays silent on this chat."),
            onError: (e) => toast.error(statusErrorMessage(e, "take over")),
          })
        }
      >
        {handoff.isPending ? "Taking over…" : "Take over"}
      </Button>
    </div>
  );
}

/** What stands where the reply box goes while the chat has not loaded: a skeleton, or a reason with a way to try again. */
export function ThreadUnavailable({ gate, onRetry, retrying }: { gate: Exclude<ThreadGate, { kind: "ready" }>; onRetry: () => void; retrying: boolean }) {
  if (gate.kind === "loading") {
    return (
      <div className="border-t bg-background p-3" data-testid="thread-loading" aria-busy="true">
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  return (
    <div role="status" className="flex items-center justify-between gap-2 border-t bg-muted/30 p-3" data-testid={`thread-${gate.kind}`}>
      <p className="text-xs text-muted-foreground">{gate.reason}</p>
      {gate.kind === "error" && (
        <Button size="xs" variant="outline" disabled={retrying} onClick={onRetry}>
          {retrying ? "Trying…" : "Try again"}
        </Button>
      )}
    </div>
  );
}

/**
 * "Teach the assistant this answer?" (INBOX). After a team member answers a chat the assistant handed over, the customer's question and the
 * team's reply are offered for the business knowledge, both editable. ★NEVER SAVED UNTIL "Save to Knowledge" IS PRESSED. It is gone once saved
 * or dismissed (the offer is cleared from the thread's memory), so it does not come back for that reply. Saving is free: the knowledge route
 * stores the words and does not call a model.
 */
export function TeachAssistantCard({ threadId, store, offer }: { threadId: string; store: ComposerStore; offer: TeachOffer }) {
  const create = useCreateKbEntry();
  // ★KEYED BY THE OFFER (the caller passes `key`): a new reply starts from its own words, never from a half-edited earlier card
  const [question, setQuestion] = useState(offer.question);
  const [answer, setAnswer] = useState(offer.answer);
  const [error, setError] = useState<string | null>(null);
  const plan = teachPayload(question, answer);
  const close = () => store.update(threadId, { teach: null });
  return (
    <div className="space-y-2 border-t bg-muted/30 p-3" data-testid="teach-card">
      <p className="text-xs font-medium">Teach the assistant this answer?</p>
      <label className="block space-y-1">
        <span className="text-micro text-muted-foreground">Customer asked</span>
        <Textarea
          aria-label="Customer question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={2}
          maxLength={KB_TITLE_MAX + 50}
          className="w-full rounded-md border bg-background p-2 text-xs"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-micro text-muted-foreground">Your reply</span>
        <Textarea
          aria-label="Your reply"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          rows={3}
          maxLength={KB_CONTENT_MAX + 50}
          className="w-full rounded-md border bg-background p-2 text-xs"
        />
      </label>
      <p className="text-micro text-muted-foreground">The assistant may use this answer for any customer, so take out names, numbers and order details.</p>
      {!plan.ok && <p className="text-micro text-muted-foreground">{plan.problem}</p>}
      {error && (
        <p role="alert" className="text-xs text-warning-on-tint">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          size="xs"
          disabled={!plan.ok || create.isPending}
          data-agent-confirm="Saves this question and answer to your business knowledge, which the assistant answers from. Free."
          onClick={() => {
            if (!plan.ok) return;
            setError(null);
            create.mutate(plan.payload, {
              onSuccess: () => {
                toast.success("Saved to Knowledge. The assistant can use it from now on.");
                close();
              },
              onError: (e) => setError(actionError(e, "Saving to Knowledge")),
            });
          }}
        >
          {create.isPending ? "Saving…" : "Save to Knowledge"}
        </Button>
        <Button size="xs" variant="ghost" disabled={create.isPending} onClick={close}>
          Not now
        </Button>
      </div>
    </div>
  );
}
