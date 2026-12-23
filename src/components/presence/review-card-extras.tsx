"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/console/status-pill";
import { ApiError } from "@/lib/api";
import { presenceApi } from "@/lib/api/presence";
import { savedRepliesApi } from "@/lib/api/saved-replies";
import { useNow } from "@/hooks/use-now";
import { reviewerLabel } from "@/lib/review-reply";
import { autoReplyView, heldWords, shownPeaks, similarLine, similarShowLabel, supportLine, triagePills, type QueueReview } from "@/lib/presence-reviews";

/** Markup only. The words and rules are in `lib/presence-reviews.ts`. Everything here is about one review in the Presence Reviews queue. */

/** The place, what Peakhour noticed (complaint, order, sensitive), the shared Support status and the "similar" line. */
export function ReviewBadges({ item }: { item: QueueReview }) {
  const pills = triagePills(item);
  const similar = similarLine(item.similar, item.body);
  return (
    <div className="mt-1.5 flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5 text-micro text-muted-foreground">
        {item.place ? <span>{item.place.name}</span> : null}
        {pills.map((p) => (
          <StatusPill key={p.key} tone={p.tone}>
            {p.text}
          </StatusPill>
        ))}
        {item.review.order?.product ? <span>{item.review.order.product}</span> : null}
      </div>
      <p className="text-micro text-muted-foreground">
        <Link className="underline underline-offset-2" href={item.support.href}>
          {supportLine(item.support.status)}
        </Link>
      </p>
      {similar ? <SimilarStrip similar={item.similar} line={similar} /> : null}
    </div>
  );
}

/**
 * "You answered a similar delivery review twice this month. Open them to keep this reply consistent. Free. [Show the 2]" (prototype, Presence > Reviews).
 * Show the N reads the replied reviews the api matched (their ids come with the queue row), free: a read. A read that fails says so and offers Try again,
 * never an empty list. Nothing is sent from here.
 */
export function SimilarStrip({ similar, line, defaultOpen = false }: { similar: QueueReview["similar"]; line: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const show = similarShowLabel(similar);
  const q = useQuery({ queryKey: ["presence", "reviews", "similar", show?.ids.join(",") ?? ""], queryFn: () => presenceApi.similarReviews(show!.ids), enabled: open && show !== null, staleTime: 60_000 });
  return (
    <div className="flex flex-col gap-1.5 rounded-md border bg-muted/30 p-2" data-testid="similar-strip">
      <p className="text-micro text-muted-foreground">
        {line} Open them to keep this reply consistent. Free.
        {show ? (
          <Button type="button" size="sm" variant="ghost" className="ml-1 h-6 px-2 text-micro" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? "Hide" : show.label}
          </Button>
        ) : null}
      </p>
      {open && show ? (
        q.isError ? (
          <p role="alert" className="flex flex-wrap items-center gap-2 text-micro text-destructive">
            We could not read those reviews. This is a problem loading them, not an empty list.
            <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-micro" onClick={() => void q.refetch()}>Try again</Button>
          </p>
        ) : q.isPending ? (
          <p className="text-micro text-muted-foreground" aria-busy="true">Loading the reviews you answered...</p>
        ) : q.data.items.length === 0 ? (
          <p className="text-micro text-muted-foreground">Those reviews are no longer available to show.</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Reviews you answered">
            {q.data.items.map((r) => (
              <li key={r._id} className="rounded border bg-background p-2 text-xs">
                <p className="flex items-center gap-2 font-medium">
                  {reviewerLabel(r)}
                  {typeof r.review.rating === "number" ? <span className="font-normal text-muted-foreground">{r.review.rating} of 5</span> : null}
                </p>
                {r.body ? <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">{r.body}</p> : null}
                <p className="mt-1 font-medium">Your reply</p>
                <p className="whitespace-pre-wrap text-muted-foreground">{r.review.replyPublished}</p>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}

/**
 * The thank-you record on a review, in words that match what the api does. Peakhour never sends a doubtful one again by itself: a reply that is ready, that may not have gone out, or that did not go through is shown
 * with its words and a Send button, and a press goes through the normal publish (with its confirm box). What a dropped one cost is said, so the Peaks are explained.
 */
export function AutoReplyNote({ item, onSend, onEdit, disabled }: { item: QueueReview; onSend: (text: string) => void; onEdit: (text: string) => void; disabled?: boolean }) {
  const now = useNow();
  const a = item.review.autoReply;
  const view = autoReplyView(a, now, item.review.replyPublished);
  if (!a || view === "none") return null;
  const cost = a.peaks && a.peaks > 0 ? ` It cost ${shownPeaks(a.peaks)} Peaks.` : "";
  const box = "mt-2 rounded-md border bg-muted/40 p-2 text-xs";
  if (view === "writing") {
    return (
      <div className={box}>
        <p className="font-medium">Peakhour is writing a thank-you</p>
        <p className="mt-0.5 text-muted-foreground">Nothing has been sent.</p>
      </div>
    );
  }
  if (view === "stalled") {
    return (
      <div className={box}>
        <p className="font-medium">A thank-you did not finish</p>
        <p className="mt-0.5 text-muted-foreground">Nothing was sent. You can reply yourself below.</p>
      </div>
    );
  }
  if (view === "dropped") {
    return (
      <div className={box}>
        <p className="font-medium">Peakhour wrote a thank-you and did not send it</p>
        <p className="mt-0.5 text-muted-foreground">{heldWords(a.heldReason)}{cost}</p>
        {a.text ? <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">{a.text}</p> : null}
      </div>
    );
  }
  if (view === "sent") {
    return (
      <div className="mt-2 rounded-md border border-success/30 bg-success/5 p-2 text-xs">
        <p className="font-medium">Peakhour sent this thank-you</p>
        <p className="mt-0.5 text-muted-foreground">It is in your work log.{cost} To change it, edit the reply below and update it.</p>
      </div>
    );
  }
  if (view === "held") {
    return (
      <div className={box}>
        <p className="font-medium">Peakhour held a thank-you for you</p>
        <p className="mt-0.5 text-muted-foreground">{heldWords(a.heldReason)} Nothing was sent.{cost}</p>
        {a.text ? <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">{a.text}</p> : null}
      </div>
    );
  }
  // ready, or possibly sent (unconfirmed): the words and a Send button
  const title = view === "unconfirmed" ? "Peakhour could not tell whether a thank-you went out" : a.heldReason === "did_not_go_through" ? "A thank-you did not go through" : a.heldReason === "unverified" ? "Check before you send this thank-you again" : "A thank-you is ready for you";
  return (
    <div className="mt-2 rounded-md border border-primary/30 bg-primary/5 p-2 text-xs">
      <p className="font-medium">{title}</p>
      {view === "unconfirmed" ? <p className="mt-0.5 text-muted-foreground">If it is not on your listing, you can send it. Peakhour will not send it again by itself.{cost}</p> : cost ? <p className="mt-0.5 text-muted-foreground">{cost.trim()}</p> : null}
      {a.text ? <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">{a.text}</p> : null}
      {a.heldReason && view !== "unconfirmed" && a.heldReason !== "did_not_go_through" ? <p className="mt-0.5 text-muted-foreground">{heldWords(a.heldReason)}</p> : null}
      {a.text ? (
        <span className="mt-1.5 flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={disabled} onClick={() => onSend(a.text ?? "")}>
            Send
          </Button>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={disabled} onClick={() => onEdit(a.text ?? "")}>
            Edit first
          </Button>
        </span>
      ) : null}
    </div>
  );
}

/** Your saved replies, filled for this review ({first name}, {product}, {shop}), a different wording each time. Free. They go into the box; nothing is sent. */
export function SavedReplyChips({ item, onFill, disabled }: { item: QueueReview; onFill: (text: string) => boolean; disabled?: boolean }) {
  const q = useQuery({ queryKey: ["saved-replies", item.source], queryFn: () => savedRepliesApi.list({ channel: item.source as never }), staleTime: 5 * 60_000, refetchOnWindowFocus: false });
  const fill = useMutation({
    mutationFn: (id: string) => presenceApi.fillSavedReply(item._id, id),
    onSuccess: (res) => {
      if (!onFill(res.text)) toast.error("That reply doesn't fit. Shorten what you have first.");
      else if (res.missing.length > 0) toast.message(`Fill in ${res.missing.join(", ")} yourself before you publish.`);
    },
    onError: (err) => toast.error(err instanceof ApiError && err.message ? err.message : "Couldn't fill that reply. Try again in a moment."),
  });
  if (q.isError) return <span className="text-micro text-destructive">Couldn&apos;t load your saved replies.</span>;
  const replies = (q.data?.replies ?? []).filter((r) => r.status === "active").slice(0, 4);
  if (replies.length === 0) return null;
  return (
    <span className="flex flex-wrap items-center gap-1" role="group" aria-label="Saved replies for this review">
      {replies.map((r) => (
        <Button key={r.id} size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={disabled || fill.isPending} onClick={() => fill.mutate(r.id)}>
          {r.title}
        </Button>
      ))}
      <span className="text-micro text-muted-foreground">Free</span>
    </span>
  );
}

/** "Mark as likely spam" (stored; the review leaves Waiting on you) and a link to the network's own report page. Nothing is reported or deleted from here. */
export function SpamActions({ item, onChanged }: { item: QueueReview; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const marked = Boolean(item.review.spam);
  async function toggle() {
    setBusy(true);
    try {
      if (marked) await presenceApi.unmarkReviewSpam(item._id);
      else await presenceApi.markReviewSpam(item._id);
      toast.success(marked ? "Back in your list." : "Marked as likely spam. It is out of Waiting on you.");
      onChanged();
    } catch {
      toast.error("Couldn't update this review. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2">
      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={() => void toggle()}>
        {marked ? "Not spam" : "Mark as likely spam"}
      </Button>
      {item.report ? (
        <a className="text-xs underline underline-offset-2" href={item.report.url} target="_blank" rel="noopener noreferrer">
          {`Report on ${item.report.label} (opens ${item.report.label})`}
        </a>
      ) : null}
    </div>
  );
}
