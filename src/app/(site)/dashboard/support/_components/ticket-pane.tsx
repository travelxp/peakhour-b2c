"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { AttachmentGallery } from "@/components/support/attachment-gallery";
import { useReopenTicket, useSupportDetail } from "@/hooks/use-support";
import { useLocale } from "@/hooks/use-locale";
import { ApiError } from "@/lib/api";
import { openFeedback } from "@/lib/dashboard-events";
import { isLine, reopenWindow, replyLine, visibleThread } from "@/lib/support/view";
import { doneWords, firstName, kindAndArea, outcomeWords, statusWords, ticketLabel, titleOf } from "@/lib/support/words";
import { useAuth } from "@/providers/auth-provider";
import { ReplyBox } from "./reply-box";

/**
 * One ticket, the merchant's view: what they wrote, the files, our replies and status lines, a box to answer, and, once it is done,
 * the reason and "Still a problem" for 14 days. The api strips the team's notes, the analysis and the urgency before it answers.
 */
export function TicketPane({ id, onBack }: { id: string; onBack: () => void }) {
  const q = useSupportDetail(id);
  const { user } = useAuth();
  const { formatDateTime, formatDate } = useLocale();
  const reopen = useReopenTicket(id);

  const back = (
    <Button variant="ghost" size="sm" className="-ml-2 w-fit lg:hidden" onClick={onBack}>
      <ArrowLeft aria-hidden className="size-4" />
      Back to tickets
    </Button>
  );

  if (q.isError && !q.data) {
    const status = q.error instanceof ApiError ? q.error.status : 0;
    const restricted = q.error instanceof ApiError && q.error.code === "RESTRICTED";
    return (
      <div className="space-y-3">
        {back}
        {restricted ? (
          <div role="status" className="space-y-1 rounded-lg border border-dashed p-5 text-sm">
            <strong className="font-display text-base font-semibold">Only owners and admins can read this ticket</strong>
            <p className="text-muted-foreground">Tickets about billing and Peaks stay with the owner and admins of this business.</p>
          </div>
        ) : status === 404 || status === 400 ? (
          <div role="status" className="space-y-2 rounded-lg border border-dashed p-5 text-sm">
            <strong className="font-display text-base font-semibold">This ticket isn&apos;t in this business</strong>
            <p className="text-muted-foreground">It may belong to another business you have open, or it was removed.</p>
            <Button size="sm" variant="outline" onClick={onBack}>
              Show all tickets
            </Button>
          </div>
        ) : (
          <ErrorState what="this ticket" onRetry={() => void q.refetch()} />
        )}
      </div>
    );
  }
  const t = q.data;
  if (!t) {
    return (
      <div role="status" aria-busy="true" aria-label="Loading ticket" className="space-y-3">
        {back}
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const status = t.status === "done" ? { label: doneWords(t.outcome), tone: statusWords("done").tone } : statusWords(t.status);
  const thread = visibleThread(t.comments);
  const line = replyLine(t);
  const window_ = reopenWindow(t.reopenUntil);
  const raiser = t.mine ? "you" : t.createdByName;
  const reopenError = reopen.error instanceof ApiError ? (reopen.error.code === "REOPEN_EXPIRED" ? "The 14 days to open this again are over. Raise a new ticket instead." : reopen.error.message) : reopen.isError ? "Couldn't open it again. Try again." : null;

  return (
    <div className="space-y-3.5">
      {back}
      <section className="space-y-3 rounded-lg border bg-card p-4" aria-labelledby={`ticket-${t._id}`}>
        <div className="flex flex-wrap items-start gap-2">
          <h2 id={`ticket-${t._id}`} className="min-w-0 flex-1 font-display text-base font-semibold wrap-break-word">
            {titleOf(t)}
          </h2>
          <StatusPill tone={status.tone}>{status.label}</StatusPill>
        </div>
        <p className="text-sm text-muted-foreground">
          {ticketLabel(t.ticketNumber)} · {kindAndArea(t.category, t.moduleLabel)} · raised by {raiser}, {formatDateTime(t.createdAt)}
        </p>
        {line && <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm">{line}</p>}
        <p className="whitespace-pre-wrap text-sm">{t.description}</p>
        <AttachmentGallery items={t.attachments} />

        {thread.length > 0 && (
          <ol aria-label="Conversation" className="space-y-2">
            {thread.map((c) =>
              isLine(c) ? (
                <li key={c._id} className="text-center text-xs text-muted-foreground">
                  {c.body} · {formatDateTime(c.createdAt)}
                </li>
              ) : (
                <li key={c._id} className={`flex flex-col gap-1 ${c.type === "customer" ? "items-end" : "items-start"}`}>
                  <div className={`max-w-[85%] space-y-1.5 rounded-lg px-3 py-2 text-sm ${c.type === "customer" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                    <p className="whitespace-pre-wrap">{c.body}</p>
                    <AttachmentGallery items={c.attachments} />
                  </div>
                  <span className="text-micro text-muted-foreground">
                    {c.type === "customer" ? (c.mine ?? (!!c.createdByName && c.createdByName === user?.name) ? "You" : c.author || c.createdByName || "Someone on your team") : c.createdByName ? `${c.createdByName} from Peakhour` : "Peakhour"} · {formatDateTime(c.createdAt)}
                  </span>
                </li>
              ),
            )}
          </ol>
        )}

        {t.status === "done" ? (
          <div className="space-y-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm">
            <p>
              <b>Done · {outcomeWords(t.outcome) || "finished"}.</b>{" "}
              {window_.open && window_.until ? `Still a problem? You can open it again until ${formatDate(window_.until)}.` : "If it's still a problem, raise a new ticket."}
            </p>
            {t.resolution?.notes ? <p className="whitespace-pre-wrap text-muted-foreground">{t.resolution.notes}</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              {window_.open ? (
                <Button size="sm" variant="outline" disabled={reopen.isPending} onClick={() => reopen.mutate()}>
                  {reopen.isPending ? "Opening…" : "Still a problem"}
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={() => openFeedback({ kind: t.category === "question" ? "question" : t.category === "bug" ? "bug" : "idea" })}>
                  Raise a new ticket
                </Button>
              )}
              {reopenError && (
                <span role="alert" className="text-destructive-on-tint">
                  {reopenError}
                </span>
              )}
            </div>
          </div>
        ) : (
          <ReplyBox ticketId={t._id} placeholder={t.status === "waiting" ? `Answer ${t.assignedFirstName ?? "Peakhour"}…` : "Add something, or another screenshot…"} />
        )}

        <p className="text-xs text-muted-foreground">
          We tell {firstName(t.createdByName, "the person who raised it")} here, by email and on WhatsApp when this changes.{" "}
          <Link href="/dashboard/settings/preferences" className="underline underline-offset-2">
            Change how
          </Link>
        </p>
      </section>
    </div>
  );
}
