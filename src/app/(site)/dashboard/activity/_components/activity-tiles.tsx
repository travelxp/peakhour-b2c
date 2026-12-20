"use client";

import { Tile, TileGrid } from "@/components/console/tile";
import { useCreditsHistory } from "@/hooks/use-credits";
import { useWorkLogSummary } from "@/hooks/use-work-log";
import { tileCounts, peaksInWindow } from "@/lib/activity-tiles";

/** The four counts at the top. Each links to where its results live; none compares with an earlier period (Activity is a record). */
export function ActivityTiles({ days, from, to }: { days: number; from: string; to: string }) {
  const log = useWorkLogSummary({ window: { days } });
  const history = useCreditsHistory();
  const c = log.raw ? tileCounts(log.raw.rows) : null;
  const na = log.status === "error" ? "Could not load" : undefined;
  const peaks = history.data ? peaksInWindow(history.data.days, from, to) : null;
  return (
    <TileGrid>
      <Tile label="Posts published" value={c?.posts.toLocaleString("en-US")} na={na} source="see results" href="/dashboard/content/results" />
      <Tile label="Customer chats answered" value={c?.chats.toLocaleString("en-US")} na={na} source="open Inbox" href="/dashboard/inbox" />
      <Tile label="Prices and budgets changed" value={c?.changes.toLocaleString("en-US")} na={na} source="see each change" href="/dashboard/commerce/pricing" />
      <Tile
        label="Peaks spent"
        value={peaks?.toLocaleString("en-US")}
        na={history.isError ? "Could not load" : undefined}
        source={peaks !== null && days > 30 ? "last 30 days, after refunds · see Peaks" : "charged, after refunds · see Peaks"}
        href="/dashboard/peaks"
      />
    </TileGrid>
  );
}
