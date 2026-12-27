"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/inbox/sdk-button";
import { Textarea } from "@ui-sdk/react/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useCreateKbEntry } from "@/hooks/use-knowledge-base";
import { actionError } from "@/lib/inbox-customer";
import {
  KB_CONTENT_MAX,
  KB_TITLE_MAX,
  teachPayload,
  type ComposerStore,
  type TeachOffer,
  type ThreadGate,
} from "@/lib/wa-inbox-reply";

/**
 * INBOX: the parts of the Inbox's reply area that say who is answering and why a reply box is or is not there. Markup only: what each says
 * is `lib/wa-inbox-reply.ts`'s (`threadGate`, `teachPayload`), tested there.
 */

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
 * "Save this answer for next time?" (INBOX). After a team member answers a chat the assistant handed over, the customer's question and the
 * team's reply are offered for the business knowledge, both editable. It is ONE LINE (Review and save, Not now) in the area above the reply box;
 * Review and save opens the two fields in place. ★NEVER SAVED UNTIL "Save" IS PRESSED. It is gone once saved or dismissed (the offer is cleared
 * from the thread's memory), so it does not come back for that reply. Saving is free: the knowledge route stores the words and does not call a model.
 */
export function TeachAssistantCard({ threadId, store, offer }: { threadId: string; store: ComposerStore; offer: TeachOffer }) {
  const create = useCreateKbEntry();
  // ★KEYED BY THE OFFER (the caller passes `key`): a new reply starts from its own words, never from a half-edited earlier card
  const [question, setQuestion] = useState(offer.question);
  const [answer, setAnswer] = useState(offer.answer);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const plan = teachPayload(question, answer);
  const close = () => store.update(threadId, { teach: null });
  const save = (
    <Button
      size="xs"
      disabled={!plan.ok || create.isPending}
      data-agent-confirm="Saves this question and answer to your business knowledge, which the assistant answers from. Free."
      onClick={() => {
        if (!plan.ok) return;
        setError(null);
        create.mutate(plan.payload, {
          onSuccess: () => {
            toast.success("Saved. The assistant can use it from now on.");
            close();
          },
          onError: (e) => setError(actionError(e, "Saving to Knowledge")),
        });
      }}
    >
      {create.isPending ? "Saving…" : "Save"}
    </Button>
  );
  if (!open) {
    return (
      <div role="group" aria-label="Save this answer" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t bg-background px-3 py-2 text-sm" data-testid="teach-card">
        <p className="min-w-44 flex-1">Save this answer for next time?</p>
        <div className="flex items-center gap-1.5">
          <Button size="xs" onClick={() => setOpen(true)}>
            Review and save
          </Button>
          <Button size="xs" variant="ghost" onClick={close}>
            Not now
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div role="group" aria-label="Save this answer" className="max-h-72 space-y-2 overflow-y-auto border-t bg-muted/30 p-3" data-testid="teach-card">
      <p className="text-sm font-medium">Save this answer</p>
      <label className="block space-y-1">
        <span className="text-micro text-muted-foreground">Question</span>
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
        <span className="text-micro text-muted-foreground">Answer</span>
        <Textarea
          aria-label="Your reply"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          rows={3}
          maxLength={KB_CONTENT_MAX + 50}
          className="w-full rounded-md border bg-background p-2 text-xs"
        />
      </label>
      <p className="text-micro text-muted-foreground">Remove names and order details. The assistant may use this answer for any customer.</p>
      {!plan.ok && <p className="text-micro text-muted-foreground">{plan.problem}</p>}
      {error && (
        <p role="alert" className="text-xs text-warning-on-tint">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        {save}
        <Button size="xs" variant="ghost" disabled={create.isPending} onClick={close}>
          Not now
        </Button>
      </div>
    </div>
  );
}
