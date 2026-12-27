"use client";

import { useQuery } from "@tanstack/react-query";
import { getCitations } from "../api";
import { usedMost } from "../lib/source-view";
import type { TrustedSource } from "../types";

/** "What your drafts used most": the busiest five sources as bars, and the totals. The last-30-days figure is left out while it loads or if it cannot be read, never shown as 0. */
export function UsedMostCard({ rows }: { rows: TrustedSource[] }) {
  const { bars, total } = usedMost(rows);
  const recent = useQuery({ queryKey: ["citations", 30], queryFn: () => getCitations(30), staleTime: 5 * 60_000, retry: false });
  if (bars.length === 0) return null;
  return (
    <section aria-labelledby="used-most-title" className="flex flex-col gap-2 rounded-lg border bg-card p-4">
      <h2 id="used-most-title" className="font-display text-base font-semibold">What your drafts used most</h2>
      <ul className="flex flex-col gap-1.5">
        {bars.map((b) => (
          <li key={b.id} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-sm">
            <span className="truncate">{b.name}</span>
            <span className="h-2 rounded-full bg-muted" aria-hidden="true">
              <span className="block h-2 rounded-full bg-primary" style={{ width: `${b.pct}%` }} />
            </span>
            <span className="tabular-nums text-muted-foreground">{b.n}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        Times used since you added them, {total} in all.
        {recent.data ? ` ${recent.data.count} ${recent.data.count === 1 ? "was" : "were"} in the last 30 days.` : ""}
      </p>
    </section>
  );
}
