"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/console/page-states";
import { useRemovedPosts } from "@/hooks/use-needs-ok";
import { dayLabel, reasonWords } from "@/lib/content-needs-ok";

/**
 * "Removed in the last 30 days", folded at the foot of the page. The list is read only when it is opened. Restore puts the post back on the list,
 * or in drafts (marked Past its date) when its useful date has passed.
 */
export function RemovedSection({ count, zone, onRestore }: { count: number; zone: string; onRestore: (r: { kind: "batch" | "news" | "idea" | "draft"; id: string; title: string }) => Promise<string | null> }) {
  const [open, setOpen] = useState(false);
  const q = useRemovedPosts(open);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <details className="rounded-lg border bg-card px-3.5 py-2.5 text-sm" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Removed in the last 30 days <span className="font-normal text-muted-foreground">· {count}</span>
      </summary>
      <div className="flex flex-col gap-2 pt-2.5">
        {q.isPending && open ? <p role="status" className="text-muted-foreground">Loading the removed posts…</p> : null}
        {q.isError ? <ErrorState what="the removed posts" onRetry={() => void q.refetch()} /> : null}
        {problem ? <p role="alert" className="text-destructive-on-tint">{problem}</p> : null}
        {q.data && q.data.items.length === 0 ? <p className="text-muted-foreground">Nothing was removed in the last 30 days.</p> : null}
        {q.data?.items.map((r) => (
          <div key={`${r.kind}:${r.id}`} className="flex items-center gap-3 border-t pt-2 first:border-t-0 first:pt-0">
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate font-semibold">{r.title}</b>
              <span className="text-micro text-muted-foreground">
                Removed{r.byName ? ` by ${r.byName}` : ""} on {dayLabel(r.removedAt, zone)}{r.reason ? ` · ${reasonWords(r.reason) || r.reason}` : ""} · can be restored until {dayLabel(r.restoreUntil, zone)}
              </span>
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy === `${r.kind}:${r.id}`}
              aria-label={`Restore ${r.title}`}
              onClick={async () => {
                setBusy(`${r.kind}:${r.id}`);
                setProblem(null);
                const w = await onRestore(r);
                setBusy(null);
                if (w) setProblem(w);
              }}
            >
              Restore
            </Button>
          </div>
        ))}
      </div>
    </details>
  );
}
