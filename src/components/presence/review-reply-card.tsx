"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmAction } from "@/components/console/confirm-action";
import { SavedReplyPicker, appendReply } from "@/components/inbox/saved-reply-picker";
import { ApiError } from "@/lib/api";
import { inboxApi, type InboxItem } from "@/lib/api/inbox";
import { presenceApi } from "@/lib/api/presence";
import { useActionCost } from "@/components/dashboard/action-cost";
import { CREDITS_KEY } from "@/hooks/use-credits";
import { toastUnhandledApiError } from "@/lib/toast-errors";
import { canOfferDraft, draftButton, DRAFT_SAVED_NOTE } from "@/lib/review-kit";
import { useLocale } from "@/hooks/use-locale";
import { AutoReplyNote, ReviewBadges, SavedReplyChips, SpamActions } from "@/components/presence/review-card-extras";
import type { QueueReview } from "@/lib/presence-reviews";
import {
  checkReplyText,
  cap,
  composerStateFor,
  networkWords,
  replyLimitOf,
  isRetryableRefusal,
  replyCharsRemaining,
  replyOutcome,
  replyRefusal,
  reviewerLabel,
  shouldAdoptPublishedReply,
  shouldRefreshAfter,
  shouldRefreshAfterRefusal,
  TRANSPORT_ERROR_CODE,
  type ReplyOutcome,
  type ReplyRefusal,
} from "@/lib/review-reply";

/**
 * One Google review, and the box that answers it (plan S0·4).
 *
 * ★★★MARKUP ONLY. Every decision this card makes — whether the box may be
 * prefilled, what a refusal means, whether `sent: true, recorded: false` is a
 * success — lives in `lib/review-reply.ts`, because this repo runs vitest
 * WITHOUT JSDOM and a rule in here is a rule nothing asserts. If you find
 * yourself writing an `if` about the reply, it belongs in that module.
 *
 * ⚠️THE ONE THING TO NOT "TIDY UP": the textarea starts EMPTY when there is an
 * AI draft. `review.replyDraft` is a suggestion pending approval, and prefilling
 * it turns Send into a one-click publish of machine-written words under the
 * merchant's name, beneath a customer's review, on a page anyone can read. The
 * suggestion is one explicit click away, which is the whole design.
 */

function Stars({ rating }: { rating?: number }) {
  if (typeof rating !== "number") {
    // ⚠️ABSENT IS NOT ZERO. An empty row of stars reads as "nobody rated this
    // well"; the honest rendering of a missing rating is to say it is missing.
    return <span className="text-micro text-muted-foreground">no rating</span>;
  }
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden
          // `fill-brand text-brand` is what commerce/reviews.tsx already uses
          // for a star; a second colour for the same thing is drift.
          className={`size-3.5 ${
            n <= rating ? "fill-brand text-brand" : "text-muted-foreground/30"
          }`}
        />
      ))}
    </span>
  );
}

function RefusalNote({ refusal }: { refusal: ReplyRefusal }) {
  return (
    <div className="rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-xs">
      <p className="font-medium">{refusal.headline}</p>
      {refusal.description && <p className="mt-0.5 text-muted-foreground">{refusal.description}</p>}
      {refusal.href && (
        <Link className="mt-1 inline-block underline underline-offset-2" href={refusal.href}>
          Open Presence
        </Link>
      )}
    </div>
  );
}

function OutcomeNote({
  outcome,
  onForce,
  sending,
}: {
  outcome: ReplyOutcome;
  onForce: () => void;
  sending: boolean;
}) {
  return (
    <div className="rounded-md border border-success/30 bg-success/5 p-2.5 text-xs">
      <p className="font-medium">{outcome.headline}</p>
      {outcome.description && <p className="mt-0.5 text-muted-foreground">{outcome.description}</p>}
      {/* ★THE OVERRIDE IS ONLY OFFERED WHERE IT MEANS SOMETHING. `force` exists
          for one case: a reply deleted in Google's own console, which our row
          still holds — so an un-forced re-send does nothing and says it
          worked. */}
      {outcome.offerForce && (
        <Button
          size="sm"
          variant="outline"
          className="mt-1.5 h-7 px-2 text-xs"
          disabled={sending}
          onClick={onForce}
        >
          Send it again anyway
        </Button>
      )}
    </div>
  );
}

export function PresenceReviewReply({ item, onChanged }: { item: InboxItem | QueueReview; onChanged: () => void }) {
  // the queue adds the place, triage, Support link and auto reply; an older caller passes a plain inbox row and gets the card without them
  const queued = "support" in item ? item : null;
  const { formatDate } = useLocale();
  const state = composerStateFor(item);
  // ★THE NETWORK'S WORDS AND CAP ARE THE ADAPTER'S (PE-R), served on the row: this card names no network and counts to no number of its own.
  const network = networkWords(item);
  const limit = replyLimitOf(item);
  const replaces = item.replyChannel?.replacesReply === true;
  const channel = { label: network, maxLength: limit, replacesReply: replaces };
  const [text, setText] = useState(state.initialText);
  const [outcome, setOutcome] = useState<ReplyOutcome | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [refusal, setRefusal] = useState<ReplyRefusal | null>(null);
  // What the box was last seeded from, and whether anybody has typed since.
  const [seen, setSeen] = useState(state.published);
  const [dirty, setDirty] = useState(false);

  // ★★ADOPT A PUBLISHED REPLY THAT ARRIVES AFTER MOUNT — a colleague answering
  // the same review, or our own write landing on a later refetch. Without this
  // the card reads "Update reply" over an empty, send-disabled box. The rule
  // (never over typed text, never adopting an absent one) is in the module;
  // this is the render-time assignment React documents for exactly this.
  if (shouldAdoptPublishedReply({ dirty, seen, incoming: state.published })) {
    setSeen(state.published);
    setText(state.published ?? "");
    // ⚠️★★AND THE NOTES GO WITH THE TEXT THEY WERE ABOUT. Swapping the box
    // contents while leaving "that's already your reply" — and its
    // force-publish button — standing over the NEW words is the same hazard
    // `edit` clears them for, reached without anybody typing.
    setRefusal(null);
    setOutcome(null);
  }

  const send = useMutation({
    mutationFn: ({ comment, force }: { comment: string; force?: boolean }) =>
      inboxApi.reply(item._id, comment, force),
    onSuccess: (res) => {
      const result = replyOutcome(res, network, replaces);
      setOutcome(result);
      setRefusal(null);
      // ⚠️★★NOT ON `published_unrecorded`. `recorded: false` means the api's
      // updateOne matched NOTHING, so the row is gone and a refetch returns a
      // list without it — unmounting this card, and with it the only place the
      // words "your reply is live, don't send it again" appear. A stale row
      // showing a true warning beats a tidy list that never mentions the reply.
      if (shouldRefreshAfter(result)) onChanged();
    },
    onError: (err) => {
      // ★★A THROW THAT IS NOT AN `ApiError` IS NOT AN ANSWER FROM THE api.
      // Offline, DNS, CORS and a dropped connection all raise a bare
      // TypeError; handing that over as an empty object classified it as
      // `unhandled` and told the merchant to contact support about their own
      // wifi. `TRANSPORT_ERROR_CODE` is where the module puts that case.
      const detail = err instanceof ApiError ? err : { code: TRANSPORT_ERROR_CODE };
      setRefusal(replyRefusal(detail, channel));
      setOutcome(null);
      if (shouldRefreshAfterRefusal(detail.code, replaces)) onChanged();
    },
  });

  const resolve = useMutation({
    mutationFn: () => inboxApi.setStatus(item._id, "resolved"),
    onSuccess: () => {
      toast.success("Done. The review is closed.");
      onChanged();
    },
    onError: () => toast.error("Couldn't update this review. Try again in a moment."),
  });

  // ★★WHAT THE LAST ATTEMPT WAS, so "Try again" repeats THAT attempt. A
  // transient failure during a FORCED re-send used to retry un-forced, which
  // the api answers "unchanged" to — so restoring a reply deleted in Google's
  // own console needed the merchant to find the force button a second time.
  const [lastForce, setLastForce] = useState(false);

  // "Draft a reply": an AI suggestion saved on the review, charged per press, price on the button first. ★IT NEVER SENDS AND NEVER FILLS
  // THE BOX: it lands as the suggestion below, one explicit click from the box, like any other suggestion.
  const qc = useQueryClient();
  const draftCost = useActionCost("presenceReviewReply");
  const draftLabel = draftButton(draftCost, Boolean(state.suggestion));
  const draft = useMutation({
    mutationFn: () => presenceApi.draftReviewReply(item._id),
    onSuccess: () => {
      toast.success(DRAFT_SAVED_NOTE);
      // the press spent Peaks: the balance (and the price beside the next button) is re-read
      void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
      onChanged();
    },
    // out of Peaks, a refusal and a failure each get the app-wide wording (and "Buy Peaks")
    onError: (err) => toastUnhandledApiError(err, "draft a reply"),
  });

  const remaining = replyCharsRemaining(text, limit);
  const checked = checkReplyText(text, { max: limit, label: network });
  const sending = send.isPending;

  /**
   * ★★EVERY NOTE ON THIS CARD IS ABOUT TEXT THAT IS NO LONGER IN THE BOX once
   * the merchant types. The dangerous one is "that's already your published
   * reply" and its "send it again anyway" button: left standing over a
   * rewritten reply, it force-publishes NEW words under a banner saying they
   * are a repeat of the old ones.
   */
  function edit(next: string) {
    setText(next);
    setDirty(true);
    setRefusal(null);
    setOutcome(null);
  }

  /** Fill the box without destroying what is in it — `appendReply` refuses
   *  rather than truncating, exactly as the saved-reply picker does. */
  function insert(body: string): boolean {
    const { text: next, fitted } = appendReply(text, body, limit ?? Number.MAX_SAFE_INTEGER);
    if (fitted) edit(next);
    return fitted;
  }

  function submit(force?: boolean) {
    // ★THE PRE-FLIGHT IS A COURTESY, NOT THE GATE. The api re-checks both rules
    // and its answer is the one that counts; this only saves a round trip to be
    // told what we already knew.
    if (!checked.ok) {
      setRefusal(replyRefusal({ code: checked.code, message: checked.message, status: 400 }, channel));
      setOutcome(null);
      return;
    }
    setLastForce(force === true);
    send.mutate({ comment: checked.comment, force });
  }

  return (
    <div className="rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Stars rating={item.review?.rating} />
            <Badge variant="outline" className="text-micro uppercase tracking-wide">
              {network}
            </Badge>
            {state.published ? (
              <Badge variant="outline" className="text-micro">
                {state.pendingCheck ? "checking" : "replied"}
              </Badge>
            ) : (
              <span className="text-micro font-medium text-warning-on-tint">unanswered</span>
            )}
            {item.status !== "queued" && (
              <Badge variant="outline" className="text-micro uppercase tracking-wide">
                {item.status.replaceAll("_", " ")}
              </Badge>
            )}
            <span className="text-micro text-muted-foreground">{formatDate(item.createdAt)}</span>
          </div>
          {/* ★THE WEBHOOK WRITES NO `contact` ON A REVIEW ROW — it puts the
              reviewer in the SUBJECT ("New 4★ review from Jo Smith"), so a card
              reading only `contact.name` said "A customer" above every review
              and never rendered the field carrying the name. */}
          <p className="truncate text-sm font-medium">{reviewerLabel(item)}</p>
          {item.body && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{item.body}</p>}
          {queued ? <ReviewBadges item={queued} /> : null}
        </div>
        {item.status !== "resolved" && item.status !== "closed" && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 shrink-0 px-2 text-xs"
            disabled={resolve.isPending}
            onClick={() => resolve.mutate()}
          >
            Done
          </Button>
        )}
      </div>

      {queued ? <AutoReplyNote item={queued} disabled={sending} onEdit={(words) => { if (!insert(words)) toast.error("The thank-you doesn't fit. Shorten your reply first."); }} onSend={(words) => { if (limit != null && words.length > limit) { toast.error("The thank-you is longer than this place allows."); return; } /* Send means exactly these words: it REPLACES the box, so what was typed there is never sent along with them */ edit(words); setConfirming(true); }} /> : null}

      {/* The reply on the listing, or waiting for the network's check. */}
      {state.published && (
        <div className="mt-2 rounded-md bg-muted/40 p-2 text-xs">
          <p className="font-medium">
            {state.pendingCheck ? `Your reply, waiting for ${network}'s check` : "Your published reply"}
            {item.review?.replyPublishedAt ? ` · ${formatDate(item.review.replyPublishedAt)}` : ""}
          </p>
          <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">{state.published}</p>
        </div>
      )}

      {/* Customers cannot see a rejected reply, so the review still needs one. */}
      {state.rejected && (
        <div className="mt-2 rounded-md bg-muted/40 p-2 text-xs">
          <p className="font-medium text-warning-on-tint">
            {cap(network)} rejected your reply, so customers can&apos;t see it
          </p>
          {state.rejected.note && (
            <p className="mt-0.5 text-muted-foreground">{state.rejected.note}</p>
          )}
        </div>
      )}

      {!state.canSend ? (
        <p className="mt-2 rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">
          {state.blockedReason}
        </p>
      ) : (
        <div className="mt-2 space-y-2">
          <Textarea
            value={text}
            onChange={(e) => edit(e.target.value)}
            rows={3}
            placeholder={
              state.published ? "Edit your reply…" : `Write a reply — it appears publicly on ${network}.`
            }
            aria-label="Reply to this review"
            disabled={sending}
          />
          <div className="flex flex-wrap items-center gap-2">
            {/* ★THE SUGGESTION IS A BUTTON, NOT A DEFAULT. It fills the box and
                leaves the person holding the pen.
                ⚠️AND IT APPENDS RATHER THAN REPLACING. Overwriting threw away
                whatever was already there — a published reply the merchant was
                part-way through editing, or a paragraph they had just typed —
                with no undo, which is the same mistake `appendReply` was
                written to stop the saved-reply picker making. */}
            {canOfferDraft(item, state.canSend) && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                disabled={sending || draft.isPending || !draftLabel.available}
                onClick={() => draft.mutate()}
              >
                {draft.isPending ? "Drafting…" : draftLabel.text}
              </Button>
            )}
            {state.suggestion && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                disabled={sending}
                onClick={() => {
                  if (!insert(state.suggestion ?? "")) {
                    toast.error("The suggestion doesn't fit — shorten your reply first.");
                  }
                }}
              >
                Use the suggested reply
              </Button>
            )}
            {queued ? <SavedReplyChips item={queued} disabled={sending} onFill={insert} /> : null}
            <SavedReplyPicker
              channel={item.source}
              draft={text}
              disabled={sending}
              onInsert={insert}
            />
            {remaining === null && <span className="ml-auto" />}
            {remaining !== null && (
              <span
                className={`ml-auto text-micro ${
                  remaining < 0 ? "text-destructive" : "text-muted-foreground"
                }`}
              >
                {remaining < 0 ? `${-remaining} over` : `${remaining} left`}
              </span>
            )}
            <Button
              size="sm"
              className="h-7 px-3 text-xs"
              disabled={sending || !checked.ok}
              onClick={() => setConfirming(true)}
            >
              {sending ? "Publishing…" : state.published ? "Update reply" : "Publish reply"}
            </Button>
          </div>

          {refusal && <RefusalNote refusal={refusal} />}
          {/* Only the transient refusals get the button back — a retry on
              LOCATION_NOT_MANAGED invites clicking the same wall. */}
          {refusal && isRetryableRefusal(refusal) && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={sending}
              onClick={() => submit(lastForce)}
            >
              Try again
            </Button>
          )}
          {/* A later rejection outdates any success note from this send. */}
          {outcome && !state.rejected && (
            <OutcomeNote
              outcome={outcome}
              sending={sending}
              onForce={() => submit(true)}
            />
          )}
        </div>
      )}
      {queued && !state.published ? <SpamActions item={queued} onChanged={onChanged} /> : null}
      <ConfirmAction
        open={confirming}
        onOpenChange={setConfirming}
        title={`Publish this reply on ${network}?`}
        what={`Anyone who finds your listing on ${network} can read it, next to the customer's review. You can edit it later.`}
        where={network}
        cost={0}
        confirmLabel="Publish reply"
        pending={sending}
        onConfirm={() => submit()}
      />
    </div>
  );
}
