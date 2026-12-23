"use client";

import { useState } from "react";
import Link from "next/link";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { Button } from "@/components/ui/button";
import { useUpkeep } from "@/hooks/use-activity";
import { fmtNum } from "@/lib/number-format";

/** "Behind the scenes": the routine jobs that let the work above happen. Read only when opened; never counted above or on Home. */
export function BehindTheScenes({ days, from }: { days: number; from?: string }) {
  const [open, setOpen] = useState(false);
  const q = useUpkeep(days, open, from);
  return (
    <details className="rounded-lg border bg-card px-4 py-3" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer font-display text-[0.9375rem] font-semibold">
        Behind the scenes{q.data ? ` · ${fmtNum(q.data.total)} routine ${q.data.total === 1 ? "job" : "jobs"}, all free` : ""}
      </summary>
      <div className="mt-2 grid gap-2">
        <p className="text-sm text-muted-foreground">Upkeep Peakhour does so the work above can happen. It is never counted above or on Home. If upkeep needs you, it shows in Needs you as a fix.</p>
        {q.isError ? (
          <ErrorState what="the routine jobs" onRetry={() => void q.refetch()} />
        ) : q.isLoading ? (
          <LoadingState shape="list" label="Loading routine jobs" />
        ) : q.data && q.data.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No routine jobs in this window.</p>
        ) : (
          <ul className="divide-y">
            {(q.data?.rows ?? []).map((r) => (
              <li key={r.kind} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="min-w-44 flex-1">
                  <b>{r.title}</b>
                  <span className="block text-micro text-muted-foreground">{r.meta}</span>
                </span>
                {r.href ? <Button asChild size="sm" variant="ghost"><Link href={r.href}>Open</Link></Button> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
