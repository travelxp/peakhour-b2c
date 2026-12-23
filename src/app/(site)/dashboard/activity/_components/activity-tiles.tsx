"use client";

import { Tile, TileGrid } from "@/components/console/tile";
import { usePeaksSpent } from "@/hooks/use-activity";
import { useWorkLogSummary } from "@/hooks/use-work-log";
import { tileCounts } from "@/lib/activity-tiles";
import { fmtNum } from "@/lib/number-format";

/** The four counts at the top. Each links to where its results live; none compares with an earlier period (Activity is a record). */
export function ActivityTiles({ days, from }: { days: number; from?: string }) {
  const log = useWorkLogSummary({ window: { days, ...(from ? { from } : {}) } });
  const spent = usePeaksSpent(days, from);
  const c = log.raw ? tileCounts(log.raw.rows) : null;
  const na = log.status === "error" ? "Could not load" : undefined;
  return (
    <TileGrid>
      <Tile label="Posts published" value={c?.posts === undefined ? undefined : fmtNum(c.posts)} na={na} source="see results" href="/dashboard/content/results" />
      <Tile label="Customer chats answered" value={c?.chats === undefined ? undefined : fmtNum(c.chats)} na={na} source="open Inbox" href="/dashboard/inbox" />
      <Tile label="Prices and budgets changed" value={c?.changes === undefined ? undefined : fmtNum(c.changes)} na={na} source="see each change" href="/dashboard/commerce/pricing" />
      <Tile
        label="Peaks spent"
        value={spent.data ? `${spent.data.partial ? "at least " : ""}${fmtNum(spent.data.peaks)}` : undefined}
        na={spent.isError ? "Could not load" : undefined}
        source="this business, charged after refunds · see Peaks"
        href="/dashboard/peaks"
      />
    </TileGrid>
  );
}
