"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, X } from "lucide-react";
import { AskButton } from "@/components/ask/ask-ui";
import { ApiError } from "@/lib/api";
import { presenceChangesApi } from "@/lib/api/presence-changes";
import { uniqueCards, cardStatus, expiryOf, TERMINAL_STATUSES, UNREAD_STATUS, UNREADABLE_STATUS, type ListingChangeCardData } from "@/lib/presence-change-card";
import { cn } from "@/lib/utils";

/**
 * A listing change Ask Peakhour prepared, with Approve and Discard (PE-09).
 *
 * MARKUP OVER `lib/presence-change-card.ts`. The headline and the before and after are the stored change's, sent by the api; the status is read
 * again here by id so a card shown later is not stale. The assistant can only prepare this card: the press below is the approval.
 */
const KEY = (id: string) => ["presence", "change", id] as const;

function wordsOf(err: unknown, kind: "approve" | "reject"): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return kind === "approve" ? "Only an admin of this business can approve a change." : "You do not have permission to discard this change.";
    return err.message;
  }
  return "That did not work. Please try again.";
}

/** One card per change, however many tool calls name it. Loaded on demand by ask-message. */
export function ListingChangeCards({ outputs }: { outputs: readonly unknown[] }) {
  return (
    <>
      {uniqueCards(outputs).map((c) => (
        <ListingChangeCard key={c.id} card={c} />
      ))}
    </>
  );
}

export function ListingChangeCard({ card }: { card: ListingChangeCardData }) {
  const qc = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  // The stored row's current status. The card's own status is what it was when the assistant prepared it, so it is never what decides the buttons:
  // a card for a change that has since been decided must not be approvable while the read is loading or if it fails. A status that cannot change
  // again needs no read.
  // A waiting card runs out of time while it is on screen: a timer re-renders it at its expiry, so it stops offering Approve without a read.
  const [now, setNow] = useState(() => Date.now());
  const expiry = expiryOf(card);
  useEffect(() => {
    if (expiry === null) return;
    const wait = expiry - Date.now();
    if (wait <= 0) return; // already past at mount: `now` started at or after it
    // setTimeout holds at most 2^31 ms; a proposal lives for days, not weeks
    const t = setTimeout(() => setNow(Date.now()), Math.min(wait + 50, 2_147_000_000));
    return () => clearTimeout(t);
  }, [expiry]);
  const lapsed = expiry !== null && expiry <= now;
  const settled = TERMINAL_STATUSES.has(card.status) || lapsed;
  const live = useQuery({
    queryKey: KEY(card.id),
    queryFn: () => presenceChangesApi.get(card.id),
    enabled: !settled,
    staleTime: 15_000,
    refetchInterval: (q) => (["approved", "applying", "submitted"].includes(q.state.data?.item.status ?? "") ? 20_000 : false),
  });
  const item = live.data?.item;
  const status = settled
    ? cardStatus(lapsed ? "expired" : card.status, { reason: card.blockedReason, label: card.networkLabel })
    : item
      ? cardStatus(item.status, {
          held: item.held?.reason ?? null,
          reason: item.reason?.message ?? null,
          reasonCode: item.reason?.code ?? null,
          liveNote: item.liveCheck?.note ?? null,
          liveOutcome: item.liveCheck?.outcome ?? null,
          liveConfirmable: item.liveCheck?.confirmable ?? null,
          label: card.networkLabel,
          expiresAt: item.expiresAt,
          now,
        })
      : live.isError
        ? UNREADABLE_STATUS
        : UNREAD_STATUS;

  const decide = useMutation({
    mutationFn: (kind: "approve" | "reject") => (kind === "approve" ? presenceChangesApi.approve(card.id) : presenceChangesApi.reject(card.id)),
    onSuccess: (res) => {
      setProblem(null);
      qc.setQueryData(KEY(card.id), res);
    },
    onError: (err, kind) => {
      setProblem(wordsOf(err, kind));
      void qc.invalidateQueries({ queryKey: KEY(card.id) });
    },
  });

  return (
    <div className="w-full max-w-[85%] space-y-2 rounded-xl border bg-card p-3 text-sm" data-testid="listing-change-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">
            {card.placeName} · {card.networkLabel} · {card.fieldLabel}
          </p>
          <p className="font-medium">{card.headline}</p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-xs",
            status.tone === "waiting" && "bg-warning/10 text-warning-on-tint",
            status.tone === "progress" && "bg-muted text-foreground",
            status.tone === "done" && "bg-success/10 text-success",
            status.tone === "problem" && "bg-destructive/10 text-destructive",
            status.tone === "closed" && "bg-muted text-muted-foreground",
          )}
        >
          {status.label}
        </span>
      </div>

      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Now</dt>
          <dd className="whitespace-pre-wrap">{card.before}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">After you approve</dt>
          <dd className="whitespace-pre-wrap">{card.after}</dd>
        </div>
      </dl>

      {card.notes.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
          {card.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {status.detail && <p className="text-xs text-muted-foreground">{status.detail}</p>}
      {problem && <p className="text-xs text-destructive">{problem}</p>}

      {status.canDecide && (
        <div className="flex gap-2">
          <AskButton variant="primary" size="sm" disabled={decide.isPending} data-agent-confirm={`Approves the listing change: ${card.headline}`} onClick={() => decide.mutate("approve")}>
            {decide.isPending && decide.variables === "approve" ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
            Approve {card.fieldLabel} change
          </AskButton>
          <AskButton size="sm" disabled={decide.isPending} onClick={() => decide.mutate("reject")}>
            <X className="size-3.5" />
            Discard {card.fieldLabel} change
          </AskButton>
        </div>
      )}
    </div>
  );
}
