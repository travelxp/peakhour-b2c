"use client";

import { DEFAULT_TEAM_TIME_ZONE } from "@/lib/team-time-zone";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { ItemGone } from "@/components/console/item-gone";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { useSearchParams } from "next/navigation";
import { needsOkItemFromOld } from "@/lib/needs-ok-link";
import { useUrlParam } from "@/hooks/use-url-param";
import { useNeedsOkQueue, type NeedsOkRow } from "@/hooks/use-needs-ok";
import { useNeedsOkActions, type PageToast } from "@/hooks/use-needs-ok-actions";
import { useOptionalAuth } from "@/providers/auth-provider";
import { CONTENT_CALENDAR, CONTENT_CREATE } from "@/lib/content-nav";
import { channelChips, chosenOf, dayLabel, goesOutLine, kindLine, queueRows, rowKey, rowsForChannel } from "@/lib/content-needs-ok";
import { channelDisplayName } from "@/lib/scheduler/format";
import { AutoWritePanel } from "./auto-write-panel";
import { NeedsOkDetail } from "./needs-ok-detail";
import { PageToastView } from "./page-toast";
import { RemovedSection } from "./removed-section";
import { WhereTiles } from "./where-tiles";

/** Where "New post" goes: the Create page. */
export const POST_SOMETHING_HREF = CONTENT_CREATE;

/** The time, refreshed each minute so "Today" and a time that has passed stay true while the page stays open. */
function useNow(everyMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

/**
 * Content > Needs your OK (template T2): what Peakhour wrote by itself, or a teammate sent, waiting for a person. One list from one read, ordered by the api.
 * Above it, where a post lives (drafts, here, scheduled) and the Automatic writing summary; below it, what was removed in the last 30 days.
 * A read that failed is named with Try again and never reads as "nothing waits"; parts the api could not read are named in a banner.
 */
export function NeedsOkScreen() {
  const query = useNeedsOkQueue();
  const [channel, setChannel] = useUrlParam("channel", "all");
  // an old link names a batch `repurposed:<id>`; the row key is `batch:<id>`
  const rawItem = useSearchParams()?.get("item") ?? null;
  const wantedKey = rawItem ? needsOkItemFromOld(rawItem) : null;
  const [toast, setToast] = useState<PageToast | null>(null);
  const notify = useCallback((t: PageToast) => setToast(t), []);
  const dismissToast = useCallback((id: number) => setToast((t) => (t && t.id === id ? null : t)), []);
  const now = useNow();
  const auth = useOptionalAuth();
  const first = query.data?.pages[0];
  const zone = first?.zone ?? DEFAULT_TEAM_TIME_ZONE;
  const actions = useNeedsOkActions(zone, notify);

  const rows = useMemo(() => (query.data ? queueRows(query.data.pages) : []), [query.data]);
  const hasMore = Boolean(query.hasNextPage);
  const chips = useMemo(() => channelChips(rows, first?.total ?? rows.length, hasMore), [rows, first?.total, hasMore]);
  // while more pages remain, a channel not in the loaded rows may still have rows on a later page: keep the choice
  const active = channel === "all" || chips.some((c) => c.key === channel) || hasMore ? channel : "all";
  const shown = useMemo(() => rowsForChannel(rows, active), [rows, active]);
  // a link names a post the chip hides (even when the chip shows nothing): it still opens, in the split, never behind an empty state
  const wantedRow = wantedKey ? rows.find((r) => rowKey(r) === wantedKey) : undefined;

  if (query.isPending) return <LoadingState shape="split" label="Loading what is waiting for your OK" />;
  if (!first) return <ErrorState what="what is waiting for your OK" onRetry={() => void query.refetch()} />;

  const failed = first.failed ?? [];
  const nothing = rows.length === 0 && !hasMore;
  const stale = query.isError && !query.isFetchNextPageError && !query.isFetching;

  return (
    <div className="flex flex-col gap-3.5">
      {stale ? <ErrorState what="the latest list" reason="This is the list from a moment ago." onRetry={() => void query.refetch()} /> : null}
      {failed.length > 0 ? <ErrorState what={failed.join(", ")} reason="Those are not counted here." onRetry={() => void query.refetch()} /> : null}

      <WhereTiles needsOk={first.total} drafts={first.elsewhere.drafts} scheduled={first.elsewhere.scheduled} />
      <AutoWritePanel />

      {nothing && failed.length === 0 ? (
        <EmptyState
          title="Nothing waits for your OK"
          text="Posts Peakhour writes on a channel set to Ask me first, and posts a teammate sends you, show up here. Scheduled posts are on Calendar. Your own drafts are in Create."
          action={<span className="flex flex-wrap justify-center gap-2"><Button asChild size="sm" variant="outline"><Link href={CONTENT_CALENDAR}>Open Calendar</Link></Button><Button asChild size="sm"><Link href={POST_SOMETHING_HREF}>Open Create</Link></Button></span>}
        />
      ) : nothing ? null : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Toolbar chips={chips.map((c) => ({ key: c.key, label: c.label, count: c.count }))} value={active} onChange={setChannel} className="flex-none" />
            <span className="text-micro text-muted-foreground">Order: goes out soonest first, then posts that lose value if late, then the likeliest to sell.</span>
          </div>
          {shown.length === 0 && !wantedRow ? (
            hasMore ? (
              <EmptyState
                title={`None for ${chips.find((c) => c.key === active)?.label ?? channelDisplayName(active)} in the posts loaded so far`}
                text="More posts are still to load, and one of them may be for this channel."
                action={
                  <span className="flex flex-wrap justify-center gap-2">
                    <Button type="button" size="sm" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? "Loading…" : "Show more"}</Button>
                    <Button size="sm" variant="outline" onClick={() => setChannel("all")}>Show all channels</Button>
                    {query.isFetchNextPageError ? <span role="alert" className="basis-full text-sm text-destructive-on-tint">Couldn&apos;t load more. Try again.</span> : null}
                  </span>
                }
              />
            ) : (
              <EmptyState title="Nothing here for this channel" text="No post for this channel waits for your OK." action={<Button size="sm" variant="outline" onClick={() => setChannel("all")}>Show all channels</Button>} />
            )
          ) : (
            <QueueSplit
              items={shown}
              itemKey={rowKey}
              listLabel="Waiting for your OK"
              strict
              held={rows}
              selectedKey={wantedKey}
              renderUnlisted={() =>
                hasMore ? (
                  <ItemGone
                    title="This post may be further down the list"
                    text="Only the first posts are loaded. Show more to look further."
                    extra={<Button type="button" size="sm" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? "Loading…" : "Show more"}</Button>}
                  />
                ) : (
                  <ItemGone what="post" />
                )
              }
              renderItem={(r) => <ListRow row={r} zone={zone} now={now} />}
              renderDetail={(r) => <NeedsOkDetail key={rowKey(r)} row={r} zone={zone} now={now} actions={actions} accountName={auth?.business?.name ?? "Your business"} />}
              listFooter={
                hasMore ? (
                  <div className="flex items-center gap-3 pt-2.5">
                    <Button type="button" variant="outline" size="sm" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                      {query.isFetchingNextPage ? "Loading…" : "Show more"}
                    </Button>
                    {query.isFetchNextPageError ? <span role="alert" className="text-sm text-destructive-on-tint">Couldn&apos;t load more. Try again.</span> : null}
                  </div>
                ) : undefined
              }
            />
          )}
        </>
      )}

      <RemovedSection count={first.removed} zone={zone} onRestore={actions.restore} />
      <PageToastView toast={toast} onDismiss={dismissToast} />
    </div>
  );
}

function ListRow({ row, zone, now }: { row: NeedsOkRow; zone: string; now: Date }) {
  const channels = (chosenOf(row).length > 0 ? chosenOf(row) : row.channels).map((c) => c.channel);
  return (
    <>
      <span className="shrink-0 pt-0.5"><ChannelLogoStack channels={channels.slice(0, 4)} size={14} /></span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <span className="truncate font-medium">{row.title}</span>
          <span className={`ml-auto shrink-0 text-micro ${row.timePassed ? "font-medium text-destructive-on-tint" : "text-muted-foreground"}`}>{goesOutLine(row, zone, now)}</span>
        </span>
        <span className="truncate text-micro text-muted-foreground">{kindLine(row)}</span>
        {row.usefulUntil ? <span><StatusPill tone="high">Useful until {dayLabel(row.usefulUntil, zone)}</StatusPill></span> : null}
      </span>
    </>
  );
}
