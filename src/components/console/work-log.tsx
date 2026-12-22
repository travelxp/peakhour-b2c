"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { EmptyState, ErrorState, LoadingState } from "./page-states";

export interface WorkLogRow {
  id: string;
  icon?: React.ReactNode;
  /** A sentence that starts with a verb: "Published 18 posts on 4 channels". Verbs only: published, replied, drafted, changed, paused, spent. */
  title: string;
  meta?: string;
  href?: string;
  linkLabel?: string;
}

/** The only verbs a work-log line may start with (Blueprint: verbs only). Exported so a page or test can check its sentences. */
export const WORK_LOG_VERBS = ["Published", "Replied", "Drafted", "Changed", "Paused", "Spent", "Skipped", "Sent", "Fixed", "Started", "Stopped", "Captured", "Resolved", "Answered"] as const;

/**
 * "What Peakhour did": one feed of past-tense sentences, newest first. `windowLabel` is the right-hand text ("last 28 days");
 * `activityHref` links to Activity (default `/dashboard/activity`). Loading, error (with Try again) and empty states are built in.
 * Example: `<WorkLog rows={log.rows} status={log.status} onRetry={log.refetch} windowLabel={w.label} />`
 */
export function WorkLog({ rows, status = "ok", onRetry, title = "What Peakhour did", windowLabel, activityHref = "/dashboard/activity", emptyText = "Nothing to show for this window yet.", className }: {
  rows: WorkLogRow[];
  status?: "ok" | "error" | "loading";
  onRetry?: () => void;
  title?: string;
  windowLabel?: string;
  activityHref?: string | null;
  emptyText?: string;
  className?: string;
}) {
  return (
    <section data-slot="work-log" className={cn("flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5", className)}>
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">{title}</h2>
        <span className="ml-auto text-sm text-muted-foreground">
          {windowLabel}
          {windowLabel && activityHref ? " · " : ""}
          {activityHref ? (
            <Link href={activityHref} className="text-state-info-on-tint hover:underline">
              Open Activity
            </Link>
          ) : null}
        </span>
      </div>
      {status === "loading" ? (
        <LoadingState shape="list" label="Loading what Peakhour did" className="[&>div]:border-0 [&>div]:p-0" />
      ) : status === "error" ? (
        <ErrorState what="what Peakhour did" onRetry={onRetry} />
      ) : rows.length === 0 ? (
        <EmptyState title={emptyText} />
      ) : (
        <ul className="flex flex-col">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2.5 border-t py-2 text-sm first:border-t-0">
              {r.icon ? <span aria-hidden className="grid size-7 flex-none place-items-center rounded-md bg-muted">{r.icon}</span> : null}
              <span className="flex min-w-44 flex-1 flex-col gap-px">
                <span className="font-semibold">{r.title}</span>
                {r.meta ? <span className="text-micro text-muted-foreground">{r.meta}</span> : null}
              </span>
              {r.href ? (
                <Link href={r.href} className="text-sm text-muted-foreground hover:text-foreground hover:underline">
                  {r.linkLabel ?? "Open"}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
