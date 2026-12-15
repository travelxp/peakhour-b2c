"use client";

import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { useTicketDetail } from "@/hooks/use-feedback";
import { useLocale } from "@/hooks/use-locale";
import { ApiError } from "@/lib/api";
import { openFeedback } from "@/lib/dashboard-events";
import { categoryWords, statusWords } from "../_lib/tickets-view";

function Card({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {aside ? <span className="ml-auto text-sm text-muted-foreground">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * One ticket, read only: what was sent, our public updates, the resolution. The api strips the team's internal notes and the AI analysis
 * before it answers, so nothing here is hidden by the page. There is no reply box because there is no route to post one: the page says
 * so and points at Send feedback.
 */
export function TicketDetail({ id, onBack, onShowAll }: { id: string; onBack: () => void; onShowAll: () => void }) {
  const q = useTicketDetail(id);
  const { formatDateTime } = useLocale();
  const back = (
    <Button variant="ghost" size="sm" className="-ml-2 w-fit lg:hidden" onClick={onBack}>
      <ArrowLeft aria-hidden className="size-4" />
      Back to tickets
    </Button>
  );

  if (q.isError && !q.data) {
    const gone = q.error instanceof ApiError && (q.error.status === 404 || q.error.status === 400);
    return (
      <div className="space-y-3">
        {back}
        {gone ? (
          <div role="status" className="space-y-2 rounded-lg border border-dashed p-5 text-sm">
            <strong className="font-display text-base font-semibold">This ticket isn&apos;t in this business</strong>
            <p className="text-muted-foreground">It may belong to another business you have open, or it was removed.</p>
            <Button size="sm" variant="outline" onClick={onShowAll}>Show all tickets</Button>
          </div>
        ) : (
          <ErrorState what="this ticket" onRetry={() => void q.refetch()} />
        )}
      </div>
    );
  }
  const ticket = q.data;
  if (!ticket) {
    return (
      <div role="status" aria-busy="true" aria-label="Loading ticket" className="space-y-3">
        {back}
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  const status = statusWords(ticket.status);
  const category = categoryWords(ticket.category);
  const comments = ticket.comments ?? [];
  return (
    <div className="space-y-3.5">
      {back}
      <Card title={ticket.ticketNumber} aside={<StatusPill tone={status.tone}>{status.label}</StatusPill>}>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={category.tone}>{category.label}</StatusPill>
          {ticket.context?.module ? <StatusPill tone="med">{ticket.context.module}</StatusPill> : null}
          <span className="text-sm text-muted-foreground">Sent {formatDateTime(ticket.createdAt)}</span>
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">What you wrote</h3>
          <p className="whitespace-pre-wrap text-sm">{ticket.description}</p>
        </div>
      </Card>
      {ticket.resolution?.notes ? (
        <Card title="Resolution" aside={`${ticket.resolution.resolvedByName} · ${formatDateTime(ticket.resolution.resolvedAt)}`}>
          <p className="whitespace-pre-wrap text-sm">{ticket.resolution.notes}</p>
        </Card>
      ) : null}
      <Card title="Updates" aside="From our team">
        {comments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No updates yet. When our team writes back, it shows here.</p>
        ) : (
          <ul className="divide-y">
            {comments.map((c) => (
              <li key={c._id} className="space-y-0.5 py-2 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold">{c.createdByName || "Peakhour team"}</span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(c.createdAt)}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">{c.body}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">
          You can&apos;t reply here. To add something, <button type="button" onClick={openFeedback} className="underline underline-offset-2">send new feedback</button>.
        </p>
      </Card>
    </div>
  );
}
