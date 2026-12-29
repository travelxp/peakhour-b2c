"use client";

import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/console/page-states";
import { useAnswerLook, useMayAnswerLook, useTicketLook } from "@/hooks/use-support-look";
import { useLocale } from "@/hooks/use-locale";
import { isLooking } from "@/lib/support-look";
import { ticketLabel } from "@/lib/support/words";
import { useAuth } from "@/providers/auth-provider";
import { LOOK_FAILED, LOOK_LIMITS, LOOK_LIMITS_US } from "./words";

/** On a ticket: may Peakhour support look at this business? The invitation, the question, Stop access, and every look there was. */
export function TicketLook(props: { id: string; ticketNumber: string | null }) {
  // support reads the ticket too; this part is the merchant's
  return isLooking() ? null : <Mine {...props} />;
}

function Mine({ id, ticketNumber }: { id: string; ticketNumber: string | null }) {
  const q = useTicketLook(id);
  const answer = useAnswerLook(id);
  const may = useMayAnswerLook();
  const { business } = useAuth();
  const { formatDate, formatDateTime } = useLocale();
  const name = business?.name ?? "this business";
  const label = ticketLabel(ticketNumber);

  if (q.isError && !q.data) return <ErrorState what="who can look at your Dashboard" onRetry={() => void q.refetch()} />;
  const v = q.data;
  if (!v) return null;
  const invite = v.ticketOpen && (v.state === "none" || v.state === "ended" || v.state === "refused");
  if (!v.looks.length && ((invite && !may) || (!invite && v.state !== "asked" && v.state !== "allowed"))) return null;

  return (
    <div className="space-y-2.5 rounded-lg border px-3 py-2.5 text-sm" data-slot="ticket-look">
      {invite && may && (
        <>
          <p className="flex gap-2">
            <Eye aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              <b>Let Peakhour support look at {name}?</b> {LOOK_LIMITS}
            </span>
          </p>
          <Button size="sm" disabled={answer.isPending} onClick={() => answer.mutate("allow")}>
            Let support look
          </Button>
        </>
      )}
      {v.state === "asked" && (
        <>
          <p>
            <b>Can Peakhour support look at {name}?</b>
          </p>
          <p>
            It’s for {label}. We want to look at: <b className="wrap-break-word">{v.reason}</b>
          </p>
          <p className="text-muted-foreground">{LOOK_LIMITS_US}</p>
          {may ? (
            <div className="flex gap-2">
              <Button size="sm" disabled={answer.isPending} onClick={() => answer.mutate("allow")}>
                Allow
              </Button>
              <Button size="sm" variant="outline" disabled={answer.isPending} onClick={() => answer.mutate("stop")}>
                No
              </Button>
            </div>
          ) : (
            <p className="text-muted-foreground">An owner or admin can answer this.</p>
          )}
        </>
      )}
      {v.state === "allowed" && (
        <div className="flex flex-wrap items-center gap-2">
          <Eye aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <b>Peakhour support can look at {name}</b>
            <span className="block text-muted-foreground">
              Allowed by {v.allowedByName}, {formatDateTime(v.allowedAt!)} · ends {formatDateTime(v.allowedUntil!)}, or when this ticket closes
            </span>
          </span>
          {may && (
            <Button size="sm" variant="outline" disabled={answer.isPending} onClick={() => answer.mutate("stop")}>
              Stop access
            </Button>
          )}
        </div>
      )}
      {answer.isError && (
        <p role="alert" className="text-destructive-on-tint">
          {LOOK_FAILED}
        </p>
      )}
      {v.looks.length > 0 && (
        <ul aria-label="When support looked" className="space-y-1.5 border-t pt-2.5 first:border-t-0 first:pt-0">
          {v.looks.map((l) => (
            <li key={l.from}>
              <b className="font-medium">
                {l.to ? `Support looked ${formatDateTime(l.from)} to ${formatDate(l.to, { hour: "numeric", minute: "2-digit" })}` : `Support is looking now, since ${formatDateTime(l.from)}`}
              </b>
              <span className="block text-muted-foreground">{l.pages.length ? `${l.pages.join(", ")} · nothing was changed` : "No page was opened"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
