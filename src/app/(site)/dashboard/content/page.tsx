"use client";

import { Suspense, useMemo } from "react";
import { useBusinessZoneState } from "@/hooks/use-business-zone";
import Link from "next/link";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { ChannelLogo } from "@/components/console/channel-logo";
import { DoNextList } from "@/components/console/do-next-list";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { useHomeSummary, type ChannelHealth } from "@/hooks/use-home-summary";
import { useDoNext } from "@/hooks/use-do-next";
import { useJobActions } from "@/hooks/use-job-actions";
import { useAnalyticsInsights, type AnalyticsInsightsResponse } from "@/hooks/use-analytics-insights";
import { useAuth } from "@/providers/auth-provider";
import { useContentResults } from "@/hooks/use-content-results";
import { useWorkLogSummary } from "@/hooks/use-work-log";
import { DidCard } from "../overview/_components/did-card";
import { completeWindow, contentViews, summaryDown, useContentNumbers, type ChannelNumbers } from "@/hooks/use-content-numbers";
import { windowFrom } from "@/lib/activity";
import { postVisits, postVisitsPrior, summaryStatus } from "@/lib/home-v2";
import { CHANNEL_PAGE, CONTENT_CHANNEL_KEYS, contentChannelKey, figure, type ContentChannelKey } from "@/lib/content-console";
import { CONTENT_CREATE, CONTENT_RESULTS } from "@/lib/content-nav";
import { channelName } from "@/lib/channel-catalogue";
import { moneyLabel, naFromApi, ordersLabel, salesTile } from "@/lib/content-results-view";
import { fmtNum } from "@/lib/number-format";

/**
 * Content home (template T1): what needs you, four totals, what Peakhour did, and the channels at full width.
 * Needs you reads the one list (`useDoNext("content")`, the same jobs and the same Do later and Ignore as Home), the totals read each channel's own numbers, and a number no endpoint gives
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
  // FIGS: the window is cut on the BUSINESS zone's days (null until the api answers: then the UTC day, and the window is recut when the zone arrives)
  const { zone: businessZone, ready: zoneReady } = useBusinessZoneState();
  const w = useWindow(businessZone);
  const needs = useDoNext("content");
  const act = useJobActions();
  const summary = useHomeSummary();
  const log = useWorkLogSummary({ pillar: "content", author: "peakhour", window: { days: w.days, ...(windowFrom(w, zoneReady) ? { from: windowFrom(w, zoneReady) } : {}) } });
  const { user } = useAuth();
  const locale = user?.preferences?.numberFormat || undefined;
  // visits from posts: Google Analytics' Organic Social channel, asked for the page's window when it is one GA offers
  const gaDays = [7, 30, 90].includes(w.days) ? w.days : undefined;
  const ga = useAnalyticsInsights(undefined, true, { windowDays: gaDays, compare: gaDays !== undefined && w.compare });

  const widgets = useMemo(() => {
    const m = new Map<ContentChannelKey, { health: ChannelHealth; needsApproval: number; needsAction: number }>();
    for (const c of summary.data?.channels ?? []) {
      const k = contentChannelKey(c.key);
      if (k) m.set(k, { health: c.health, needsApproval: c.counts.needsApproval, needsAction: c.counts.needsAction ?? 0 });
    }
    return m;
  }, [summary.data]);

  const connected = useMemo(() => {
    if (!summary.data) return null;
    return new Set<ContentChannelKey>([...widgets].filter(([, v]) => v.health !== "disconnected").map(([k]) => k));
  }, [summary.data, widgets]);

  const numbers = useContentNumbers(w, connected);
  const cw = completeWindow(w);
  // sales credited to post links; leads and visits say why they have no figure (the api's own reason)
  // a second read on the FULL window (not the complete-days span the channel figures use): one cheap own-api read that keeps the post list and sales on the whole window
  const results = useContentResults(w);
  const sales = results.data ? salesTile(results.data) : null;
  const views = contentViews(numbers, { summaryFailed: summaryDown(summary), connectedKnown: connected !== null, compare: w.compare, channelName });
  const stillLoading = views.state === "loading";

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

      <DoNextList title="Needs you" jobs={needs.jobs} status={needs.status} failed={needs.failed} onRetry={needs.refetch} onAction={act} locale={locale} />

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
        {results.data?.leads ? (
          <Tile label="Leads" value={figure(results.data.leads.now)} delta={w.compare ? deltaOf(results.data.leads.now, results.data.leads.prev, { vs: w.compareLabel, asPoints: true }) : undefined} source="LinkedIn forms and buying comments" />
        ) : (
          <Tile label="Leads" na={results.data ? naFromApi(results.data.leadsReason) : results.isError ? "Couldn't read leads from posts" : "…"} source="LinkedIn forms and buying comments" />
        )}
        <VisitsTile ga={ga.data} loading={ga.isPending} failed={ga.isError} locale={locale} vs={gaDays && w.compare ? w.compareLabel : undefined} />
        {stillLoading ? (
          <Tile label="Views" value="…" source="channels that report views" />
        ) : views.now === null ? (
          <Tile label="Views" na={views.na ?? ""} source="channels that report views" />
        ) : (
          <Tile label="Views" value={figure(views.now) + (views.atLeast ? "+" : "")} delta={deltaOf(views.now, views.prev, { vs: cw.compareLabel })} source={[views.note ?? "channels that report views", cw.to < w.to ? "up to yesterday" : ""].filter(Boolean).join(" · ")} />
        )}
      </TileGrid>

      <DidCard rows={log.raw?.rows ?? []} status={summaryStatus(log.status, !!log.raw)} onRetry={log.refetch} windowWord={`last ${Math.min(w.days, 90)} days`} note={log.note} />

      <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="content-channels">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 id="content-channels" className="font-display text-[0.9375rem] font-semibold">Channels</h2>
          <Link href={CONTENT_RESULTS} className="ml-auto text-sm font-medium underline underline-offset-4">Compare in Results</Link>
        </div>
        <TileGrid>
          {CONTENT_CHANNEL_KEYS.map((key) => (
            <ChannelTile key={key} channelKey={key} row={numbers.find((n) => n.key === key)} sales={results.data?.salesByChannel[key]} health={widgets.get(key)?.health ?? "disconnected"} needsAction={widgets.get(key)?.needsAction ?? 0} />
          ))}
        </TileGrid>
      </section>
    </PageShell>
  );
}

/** Site visits from posts: Google Analytics' Organic Social sessions. A reason only when Google Analytics is not connected or could not be read. */
function VisitsTile({ ga, loading, failed, locale, vs }: { ga: AnalyticsInsightsResponse | undefined; loading: boolean; failed: boolean; locale?: string; vs?: string }) {
  const source = "Organic social visits in Google Analytics";
  if (loading) return <Tile label="Site visits" value="…" source={source} />;
  const v = postVisits(ga, failed);
  if ("na" in v) return <Tile label="Site visits" na={v.na} source={source} />;
  const prior = postVisitsPrior(ga);
  // the change is shown only when Google Analytics answered for the window before (a page window GA does not offer has none); never a made-up zero
  return <Tile label="Site visits" value={fmtNum(v.value)} delta={vs && prior !== null ? deltaOf(v.value, prior, { vs }) : undefined} source={`${source} · ${ga?.period ?? "its own period"}`} />;
}

function ChannelTile({ channelKey, row, sales, health, needsAction }: { channelKey: ContentChannelKey; row?: ChannelNumbers; sales?: { money: readonly { amount: string; currency: string }[]; orders: number }; health: ChannelHealth; needsAction: number }) {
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
          {figure(row.views)}{row.cut ? "+" : ""} <span className="text-sm font-normal text-muted-foreground">views</span>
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
      {sales && row?.status === "ok" && row.views !== null ? <span className="text-micro text-muted-foreground">{figure(row.views)}{row.cut ? "+" : ""} views · {ordersLabel(sales.orders)}</span> : null}
      {!sales && row?.status === "ok" && row.note ? <span className="text-micro text-muted-foreground">{row.note}</span> : null}
      {needsAction > 0 ? <span className="text-micro text-destructive">{needsAction} {needsAction === 1 ? "post needs" : "posts need"} a fix</span> : null}
      <span>
        <StatusPill tone={h.tone}>{h.word}</StatusPill>
      </span>
    </Link>
  );
}
