"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { ChannelLogo } from "@/components/console/channel-logo";
import { NeedsYouList } from "@/components/console/needs-you-list";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { WorkLog } from "@/components/console/work-log";
import { useHomeSummary, type ChannelHealth } from "@/hooks/use-home-summary";
import { useNeedsYou } from "@/hooks/use-needs-you";
import { useContentResults } from "@/hooks/use-content-results";
import { useWorkLog } from "@/hooks/use-work-log";
import { sumPair, useContentNumbers, type ChannelNumbers } from "@/hooks/use-content-numbers";
import { CHANNEL_PAGE, CONTENT_CHANNEL_KEYS, contentChannelKey, figure, type ContentChannelKey } from "@/lib/content-console";
import { CONTENT_CREATE, CONTENT_RESULTS } from "@/lib/content-nav";
import { channelName } from "@/lib/channel-catalogue";
import { moneyLabel, naFromApi, ordersLabel, salesTile } from "@/lib/content-results-view";

/**
 * Content home (template T1): what needs you, four totals, what Peakhour did, and the channels at full width.
 * Needs you reads the one hook (`useNeedsYou`), the totals read each channel's own numbers, and a number no endpoint gives
 * says why it is missing instead of showing 0.
 */
export default function ContentHomePage() {
  return (
    <Suspense fallback={null}>
      <ContentHome />
    </Suspense>
  );
}

const HEALTH: Record<ChannelHealth, { tone: StatusTone; word: string }> = {
  healthy: { tone: "ok", word: "Healthy" },
  attention: { tone: "high", word: "Needs attention" },
  disconnected: { tone: "lock", word: "Not connected" },
};

function ContentHome() {
  const w = useWindow();
  const needs = useNeedsYou();
  const summary = useHomeSummary();
  const log = useWorkLog({ pillar: "content", window: w });

  const widgets = useMemo(() => {
    const m = new Map<ContentChannelKey, { health: ChannelHealth; needsApproval: number }>();
    for (const c of summary.data?.channels ?? []) {
      const k = contentChannelKey(c.key);
      if (k) m.set(k, { health: c.health, needsApproval: c.counts.needsApproval });
    }
    return m;
  }, [summary.data]);

  const connected = useMemo(() => {
    if (!summary.data) return null;
    return new Set<ContentChannelKey>([...widgets].filter(([, v]) => v.health !== "disconnected").map(([k]) => k));
  }, [summary.data, widgets]);

  const numbers = useContentNumbers(w, connected);
  // sales credited to post links; leads and visits say why they have no figure (the api's own reason)
  const results = useContentResults(w);
  const sales = results.data ? salesTile(results.data) : null;
  const views = sumPair(numbers, (r) => r.views, (r) => r.prevViews);
  const stillLoading = connected === null || numbers.some((r) => r.status === "loading");

  const items = needs.byPillar.content;
  const comments = needs.alsoWaiting.comments;
  const summaryText =
    needs.status === "ok"
      ? [items.length > 0 ? `${items.length} to review` : null, comments === null ? "comments ?" : comments > 0 ? `${comments} comments` : null]
          .filter(Boolean)
          .join(" · ") || undefined
      : undefined;

  return (
    <PageShell width="wide">
      <PageHeader
        title="Content"
        description={w.label}
        actions={
          <>
            <WindowPicker />
            <Button asChild>
              <Link href={CONTENT_CREATE}>New post</Link>
            </Button>
          </>
        }
      />

      <NeedsYouList
        items={items}
        status={needs.status}
        onRetry={needs.refetch}
        summary={summaryText}
        alsoWaiting={needs.alsoWaiting}
        alsoReasons={needs.alsoWaitingReasons}
        alsoAtLeast={needs.alsoWaitingAtLeast}
        alsoOnly={["comments"]}
        emptyText="Nothing is waiting on you in Content."
      />

      <TileGrid>
        {results.isError ? (
          <Tile label="Sales from content" na="Couldn't read sales credited to posts" source="organic post links only" />
        ) : sales === null ? (
          <Tile label="Sales from content" value="…" source="organic post links only" />
        ) : sales.kind === "value" ? (
          <Tile label="Sales from content" value={sales.value} delta={sales.compare ? deltaOf(sales.compare.now, sales.compare.prev, { vs: w.compareLabel }) : undefined} source={`${ordersLabel(sales.orders)} · organic post links only`} />
        ) : (
          <Tile label="Sales from content" na={sales.reason} source="organic post links only" />
        )}
        <Tile label="Leads" na={results.data ? naFromApi(results.data.leadsReason) : results.isError ? "Couldn't read leads from posts" : "…"} source="LinkedIn forms and buying comments" />
        <Tile label="Site visits" na={results.data ? naFromApi(results.data.visitsReason) : results.isError ? "Couldn't read visits from posts" : "…"} source="from tagged post links" />
        {stillLoading ? (
          <Tile label="Views" value="…" source="channels that report views" />
        ) : views.now === null ? (
          <Tile label="Views" na="No channel has shared views yet" source="channels that report views" />
        ) : (
          <Tile label="Views" value={figure(views.now)} delta={deltaOf(views.now, views.prev, { vs: w.compareLabel })} source="channels that report views" />
        )}
      </TileGrid>

      <WorkLog rows={log.rows} status={log.status} onRetry={log.refetch} windowLabel={log.note ?? w.label.toLowerCase()} />

      <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="content-channels">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 id="content-channels" className="font-display text-[0.9375rem] font-semibold">Channels</h2>
          <Link href={CONTENT_RESULTS} className="ml-auto text-sm font-medium underline underline-offset-4">Compare in Results</Link>
        </div>
        <TileGrid>
          {CONTENT_CHANNEL_KEYS.map((key) => (
            <ChannelTile key={key} channelKey={key} row={numbers.find((n) => n.key === key)} sales={results.data?.salesByChannel[key]} health={widgets.get(key)?.health ?? "disconnected"} />
          ))}
        </TileGrid>
      </section>
    </PageShell>
  );
}

function ChannelTile({ channelKey, row, sales, health }: { channelKey: ContentChannelKey; row?: ChannelNumbers; sales?: { money: readonly { amount: string; currency: string }[]; orders: number }; health: ChannelHealth }) {
  const h = HEALTH[health];
  const reason = row?.status === "na" || row?.status === "error" ? row.reason : undefined;
  return (
    <Link href={CHANNEL_PAGE[channelKey]} className="flex flex-col gap-1.5 rounded-lg border bg-card p-3 hover:bg-muted/50" aria-label={`${channelName(channelKey)}, ${h.word}`}>
      <ChannelLogo channel={channelKey} showName />
      {sales ? (
        // the design leads with what the channel earned (organic post links), then its views
        <span className="font-display text-2xl font-semibold leading-tight tabular-nums">{moneyLabel(sales.money)}</span>
      ) : row?.status === "ok" && row.views !== null ? (
        <span className="font-display text-2xl font-semibold leading-tight tabular-nums">
          {figure(row.views)} <span className="text-sm font-normal text-muted-foreground">views</span>
        </span>
      ) : row?.status === "ok" && row.opens != null ? (
        <span className="font-display text-2xl font-semibold leading-tight tabular-nums">
          {figure(row.opens)} <span className="text-sm font-normal text-muted-foreground">opens</span>
        </span>
      ) : row?.status === "loading" ? (
        <span className="text-sm text-muted-foreground">Loading numbers…</span>
      ) : (
        <span className="text-sm text-muted-foreground">{reason ?? "No numbers yet"}</span>
      )}
      {sales && row?.status === "ok" && row.views !== null ? <span className="text-micro text-muted-foreground">{figure(row.views)} views · {ordersLabel(sales.orders)}</span> : null}
      {!sales && row?.status === "ok" && row.note ? <span className="text-micro text-muted-foreground">{row.note}</span> : null}
      <span>
        <StatusPill tone={h.tone}>{h.word}</StatusPill>
      </span>
    </Link>
  );
}
