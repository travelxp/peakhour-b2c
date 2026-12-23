"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/console/confirm-action";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { groupGone, refreshActivityLists, useGroupDetail } from "@/hooks/use-activity";
import { useRetryJob } from "@/hooks/use-jobs";
import { canRetry, groupItemCount, metaLine, peaksWord, STATUS_WORD, type OrgRole } from "@/lib/activity";
import type { ActivityEntryWire } from "@/lib/api/console-home";
import { cn } from "@/lib/utils";
import { fmtNum } from "@/lib/number-format";

import { formatInBusinessZone } from "@/lib/zoned-format";
const TONE: Record<ActivityEntryWire["outcome"], StatusTone> = { done: "ok", failed: "crit", cancelled: "med" };
const FIX_LABEL = { reconnect: "Reconnect", add_peaks: "Add Peaks", open: "Open the page" } as const;
const timeOf = (iso: string): string => formatInBusinessZone(iso, "en-GB", { hour: "2-digit", minute: "2-digit" });

/** One item of What happened: who, what, status and what it cost, with its result one press away. A failure explains itself and offers the fix that matches. */
export function HappenedRow({ entry, role, focused, days = 30, from }: { entry: ActivityEntryWire; role: OrgRole; focused: boolean; days?: number; from?: string }) {
  return (
    <li className={cn("grid gap-2 border-t py-3 first:border-t-0", focused && "rounded-md bg-primary/5 ring-1 ring-primary")} data-outcome={entry.outcome}>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-44 flex-1">
          <b className="text-sm">{entry.title}</b>
          <p className="text-micro text-muted-foreground">{metaLine(entry)}</p>
        </div>
        <StatusPill tone={TONE[entry.outcome]}>{STATUS_WORD[entry.outcome]}</StatusPill>
        {entry.href && entry.outcome !== "failed" ? (
          <Button asChild size="sm" variant="ghost"><Link href={entry.href}>{entry.linkLabel ?? "Open"}</Link></Button>
        ) : null}
      </div>
      {entry.failure ? <FailureCard entry={entry} role={role} /> : null}
      {groupItemCount(entry) ? <GroupItems id={entry.id} days={days} from={from} count={groupItemCount(entry)!} /> : null}
    </li>
  );
}

/** "Show the 14": the conversations behind a grouped row, read only when it is opened. Each opens Inbox. */
function GroupItems({ id, days, from, count }: { id: string; days: number; from?: string; count: number }) {
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(0);
  const q = useGroupDetail(id, days, open, from);
  const qc = useQueryClient();
  // A day that has left the window is a fact, not a failure. It counts only while the row is open and the 404 came AFTER it was opened (an old cached 404, or one met on a page load, reloads nothing).
  const gone = open && q.isError && groupGone(q.error) && q.errorUpdatedAt >= openedAt;
  useEffect(() => {
    if (gone) void refreshActivityLists(qc);
  }, [gone, qc]);
  // The error stands in for the list only when there is no list to show: a failed refetch keeps what was loaded.
  const failed = q.isError && !q.data && !q.isFetching;
  const loading = !q.data && (q.isLoading || q.isFetching);
  return (
    <details
      className="rounded-md border bg-muted/40 px-3 py-2 text-sm"
      onToggle={(e) => {
        const isOpen = (e.currentTarget as HTMLDetailsElement).open;
        if (isOpen) setOpenedAt(Date.now());
        setOpen(isOpen);
      }}
    >
      <summary className="cursor-pointer font-medium">Show the {fmtNum(count)}</summary>
      <div className="mt-2 grid gap-1.5">
        {gone ? (
          <p role="status" className="text-micro text-muted-foreground">This day is no longer in the window.</p>
        ) : failed ? (
          <p role="alert" className="text-micro text-muted-foreground">We couldn&apos;t load these. <button type="button" className="underline" onClick={() => void q.refetch()}>Try again</button></p>
        ) : loading ? (
          <p role="status" className="text-micro text-muted-foreground">Loading…</p>
        ) : q.data ? (
          // the message follows the TOTAL: nothing in the day at all, or items the list could not show that Inbox still holds
          q.data.total === 0 ? (
            <p role="status" className="text-micro text-muted-foreground">These conversations are no longer marked answered, so there is nothing to list here.</p>
          ) : (
          <>
            {q.data.items.length > 0 ? <ul className="divide-y">
              {q.data.items.map((i) => (
                <li key={i.id} className="flex items-center gap-2 py-1.5">
                  <span className="min-w-44 flex-1">{i.title}</span>
                  <Button asChild size="sm" variant="ghost"><Link href={i.href} aria-label={`Open ${i.title}`}>Open</Link></Button>
                </li>
              ))}
            </ul> : null}
            {q.data.total > q.data.items.length ? <p className="text-micro text-muted-foreground">{q.data.items.length === 0 ? "" : "and "}{fmtNum((q.data.total - q.data.items.length))} more in Inbox.</p> : null}
          </>
          )
        ) : null}
      </div>
    </details>
  );
}

function FailureCard({ entry, role }: { entry: ActivityEntryWire; role: OrgRole }) {
  const f = entry.failure!;
  const retry = useRetryJob();
  const [open, setOpen] = useState(false);
  // The api says the failed try was not charged (0). If it ever sends a figure above 0, the box says it was, and never promises "not charged".
  const charged = entry.peaks !== undefined && entry.peaks > 0;
  const fix = f.fix.kind !== "none" && f.fix.href ? { label: FIX_LABEL[f.fix.kind], href: f.fix.href } : null;
  // The api is the truth once it no longer says "available"; until it catches up, a press that worked reads as running.
  const state = f.retry.state === "available" && retry.isSuccess ? "running" : f.retry.state;
  return (
    <div className="grid gap-2 rounded-md border bg-muted/40 px-3 py-2.5 text-sm">
      <p><b>What went wrong:</b> {f.what}</p>
      <div className="flex flex-wrap items-center gap-2">
        {fix ? <Button asChild size="sm" variant={f.retry.state === "available" ? "outline" : "default"}><Link href={fix.href}>{fix.label}</Link></Button> : null}
        {state === "available" && canRetry(role) && entry.jobId ? (
          <Button size="sm" aria-haspopup="dialog" aria-expanded={open} disabled={retry.isPending} onClick={() => setOpen(true)}>Try again</Button>
        ) : null}
        {state === "running" ? <span className="text-micro text-muted-foreground">Trying again{f.retry.startedAt ? ` · started ${timeOf(f.retry.startedAt)}` : ""}</span> : null}
        {state === "finished" ? <span className="text-micro text-muted-foreground">Tried again. The new run is listed in Activity.</span> : null}
      </div>
      {open && entry.jobId ? (
        <ConfirmAction
          inline
          open
          onOpenChange={setOpen}
          title={`Try “${entry.title.replace(/^Could not finish /, "")}” again?`}
          what={charged ? `Peakhour runs it again. The failed try was charged ${peaksWord(entry.peaks!)}, and pressing twice still runs it once.` : "Peakhour runs it again. The failed try was not charged, and pressing twice still runs it once."}
          cost={charged ? "Trying again is a new run, charged again if it works." : "Try again once. You are only charged if it works."}
          confirmLabel="Try again"
          pending={retry.isPending}
          onConfirm={() => {
            retry.mutate(entry.jobId!, {
              onSuccess: (r) => toast.success(r.alreadyStarted ? "It is already running again." : "Trying again."),
              onError: (e) => toast.error(e instanceof Error ? e.message : "Could not start it again."),
            });
          }}
        />
      ) : null}
    </div>
  );
}
