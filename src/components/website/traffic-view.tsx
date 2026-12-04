"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BreakdownTable, EmptyState, ErrorState, LoadingState, Tile, TileGrid, TrendChart, deltaOf } from "@/components/console";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ExplainCard } from "@/components/dashboard/explain-card";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { WhatCountsAsAWinDialog } from "@/components/growth/what-counts-as-a-win-dialog";
import { ListCard, NotConnected, SyncNow } from "@/components/website/website-parts";
import { useAnalyticsInsights, ANALYTICS_INSIGHTS_KEY, type Ga4Channel } from "@/hooks/use-analytics-insights";
import { useLocale } from "@/hooks/use-locale";
import { growthApi } from "@/lib/api/growth";
import { analyticsActions } from "@/lib/analytics-actions";
import { splitPeriods } from "@/lib/period-series";
import { ASK_ENABLED } from "@/lib/flags";
import { countedIn, sourceLabel, syncedWords } from "@/lib/website-console";
import { useSetAskEntityIds } from "@/providers/ask-context-provider";

interface ConnectionStatus {
  provider: string;
  status?: "active" | "disconnected" | "expired" | "error";
  lastSyncAt?: string;
  lastError?: string;
  account?: { externalId: string; name: string };
}

interface CapabilitiesResponse {
  capabilities: Record<string, unknown> | null;
  account?: { extra?: { properties?: Array<{ propertyId: string; displayName: string; currencyCode?: string }> } };
}

const VS_WEEK = "vs the 7 before";

/** Website › Traffic (T3): Google Analytics, in the Console's results template. */
export function TrafficView() {
  const qc = useQueryClient();
  const { formatNumber, formatDateTime } = useLocale();
  const statusQ = useQuery({ queryKey: ["integration-status", "google_analytics"], queryFn: () => api.get<ConnectionStatus>("/v1/integrations/google_analytics/status"), refetchOnWindowFocus: false });
  const capQ = useQuery({
    queryKey: ["integration-cap", "google_analytics"],
    queryFn: () => api.get<CapabilitiesResponse>("/v1/integrations/google_analytics/capabilities"),
    enabled: statusQ.data?.status === "active",
    refetchOnWindowFocus: false,
  });
  const syncMut = useMutation({
    mutationFn: () => api.post("/v1/integrations/google_analytics/sync", {}),
    onSuccess: () => {
      toast.success("Sync started. Your numbers are refreshing.");
      void qc.invalidateQueries({ queryKey: ["integration-status"] });
      void qc.invalidateQueries({ queryKey: [ANALYTICS_INSIGHTS_KEY] });
    },
    onError: (e: Error) => toast.error(e.message ?? "Sync failed"),
  });
  // The chosen GA4 property is saved on the connection (the field the hourly sync reads), then a sync is started.
  const setPropertyMut = useMutation({
    mutationFn: (propertyId: string) => api.put("/v1/integrations/google_analytics/ga4-property", { propertyId }),
    onSuccess: () => {
      toast.success("Property selected. Syncing now.");
      void qc.invalidateQueries({ queryKey: ["integration-cap"] });
      void qc.invalidateQueries({ queryKey: [ANALYTICS_INSIGHTS_KEY] });
      void qc.invalidateQueries({ queryKey: ["measurement-health"] });
      syncMut.mutate();
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not select the property"),
  });

  const status = statusQ.data;
  const properties = capQ.data?.account?.extra?.properties ?? [];
  const selectedPropertyId = (capQ.data?.capabilities as Record<string, unknown> | undefined)?.propertyId as string | undefined;
  useSetAskEntityIds({ propertyId: selectedPropertyId });
  const isWorking = status?.status === "active" || status?.status === "error";
  const insightsQ = useAnalyticsInsights(selectedPropertyId, isWorking);
  const winQ = useQuery({ queryKey: ["growth-settings"], queryFn: () => growthApi.settings(), staleTime: 5 * 60_000, refetchOnWindowFocus: false });
  const [winOpen, setWinOpen] = useState(false);

  const header = (
    <PageHeader
      title="Traffic"
      description="Who visits your site, where they come from and what they read. Numbers come from your Google Analytics, over its own last 30 days."
      actions={isWorking ? <SyncNow onSync={() => syncMut.mutate()} pending={syncMut.isPending} syncedText={syncedWords(status?.lastSyncAt, (iso) => formatDateTime(iso))} /> : undefined}
    />
  );

  if (statusQ.isPending) {
    return (
      <PageShell width="wide">
        <OAuthConnectResult />
        {header}
        <LoadingState shape="tiles" label="Loading Traffic" />
      </PageShell>
    );
  }
  if (statusQ.isError) {
    return (
      <PageShell width="wide">
        {header}
        <ErrorState what="your Google Analytics connection" onRetry={() => void statusQ.refetch()} />
      </PageShell>
    );
  }
  if (!isWorking) {
    return (
      <PageShell width="wide">
        <OAuthConnectResult />
        {header}
        <NotConnected what="Google Analytics 4" expired={status?.status === "expired"} />
      </PageShell>
    );
  }

  const data = insightsQ.data;
  const funnel = data?.funnel;
  const d = data?.digest;
  const weekly = d?.hasComparison ? d.trend : null;
  const trend = data?.trend ?? [];
  const weekCompare = splitPeriods(trend as unknown as Array<{ date: string; [k: string]: string | number }>, "sessions", 7);
  const winDefinition = winQ.data?.settings.winDefinition;
  const winKnown = winQ.data !== undefined;
  const somethingCounts = winDefinition !== undefined || (funnel?.conversions ?? 0) > 0;
  const winConfigured = winKnown ? somethingCounts : true;
  const showGa4Conversions = winDefinition === undefined ? (funnel?.conversions ?? 0) > 0 : winDefinition.source === "analytics_key_event";
  const actions = data && data.configured && !data.pending ? analyticsActions(data, { winConfigured }) : [];
  const windowWords = data?.period ?? "last 30 days";
  const changeNote = "change is the last 7 days against the 7 before";

  let body: React.ReactNode;
  if (insightsQ.isPending) body = <LoadingState shape="tiles" label="Loading your analytics" />;
  else if (insightsQ.isError || !data) body = <ErrorState what="your analytics" reason="Try a sync from Connection and property below." onRetry={() => void insightsQ.refetch()} />;
  else if (!data.configured) body = <EmptyState title="No GA4 property is selected yet" text="Pick one under Connection and property below to start seeing your numbers." />;
  else if (data.pending) body = <EmptyState title="Your data is still syncing" text="The funnel, trend and top pages appear here shortly." />;
  else {
    const channels = data.channels ?? [];
    const chartData = weekCompare ? weekCompare.rows.map((r) => ({ date: r.date, value: r.current, prior: r.previous })) : trend.map((t) => ({ date: t.date, value: t.sessions }));
    body = (
      <>
        <TileGrid>
          <Tile label="People" value={funnel ? formatNumber(funnel.totalUsers) : undefined} na={funnel ? undefined : "No figure yet"} delta={weekly ? deltaOf(weekly.totalUsers.now, weekly.totalUsers.prev, { vs: VS_WEEK }) : undefined} source={`different visitors · Google Analytics · ${windowWords}; ${changeNote}`} />
          <Tile label="Visits" value={funnel ? formatNumber(funnel.sessions) : undefined} na={funnel ? undefined : "No figure yet"} delta={weekly ? deltaOf(weekly.sessions.now, weekly.sessions.prev, { vs: VS_WEEK }) : undefined} source={`all visits · Google Analytics · ${windowWords}`} />
          <Tile
            label="Stayed and read"
            value={funnel ? `${funnel.engagementRatePct}%` : undefined}
            na={funnel ? undefined : "No figure yet"}
            delta={weekly ? deltaOf(weekly.engagementRate.now * 100, weekly.engagementRate.prev * 100, { asPoints: true, vs: `points ${VS_WEEK}` }) : undefined}
            source="visits that lasted or read more than one page · Google Analytics"
          />
          {showGa4Conversions && funnel ? <Tile label="Outcomes" value={formatNumber(funnel.conversions)} delta={weekly ? deltaOf(weekly.conversions.now, weekly.conversions.prev, { vs: VS_WEEK }) : undefined} source="what you count as a win · Google Analytics" /> : <Tile label="Orders from the site" na="Orders matched to visits are not available yet" />}
        </TileGrid>

        <ListCard title="Visits by day" aside={weekCompare ? "dashed: the 7 days before" : windowWords}>
          {chartData.length === 0 ? (
            <p className="text-sm text-muted-foreground">No daily figures yet.</p>
          ) : (
            <TrendChart
              pillar="presence"
              label="Visits"
              priorLabel="The 7 days before"
              data={chartData}
              ariaLabel={weekCompare ? `Visits by day. ${formatNumber(weekCompare.currentTotal)} in the last 7 days, against ${formatNumber(weekCompare.previousTotal)} in the 7 before.` : `Visits by day, ${windowWords}.`}
              valueFormatter={(v) => formatNumber(v)}
            />
          )}
        </ListCard>

        <BreakdownTable<Ga4Channel>
          caption="Where visitors come from"
          rows={channels}
          rowKey={(c) => c.channel}
          initialSort={{ key: "sessions", dir: "desc" }}
          empty={<p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No source data yet.</p>}
          columns={[
            { key: "channel", header: "Source", render: (c) => sourceLabel(c.channel), sortValue: (c) => c.channel },
            { key: "sessions", header: "Visits", numeric: true, render: (c) => formatNumber(c.sessions) },
            ...(showGa4Conversions ? [{ key: "conversions", header: "Outcomes", numeric: true, render: (c: Ga4Channel) => formatNumber(c.conversions) }] : []),
            {
              key: "counted",
              header: "Counted in",
              render: (c) => {
                const where = countedIn(c.channel);
                return where.href ? <Link className="underline" href={where.href}>{where.label}</Link> : where.label;
              },
            },
          ]}
        />

        <div className="grid items-start gap-3.5 lg:grid-cols-2">
          <ListCard title="Top pages" aside="views">
            {data.pages.length === 0 ? (
              <p className="text-sm text-muted-foreground">No page data yet.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {data.pages.map((p) => (
                  <li key={p.pagePath} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                    <span className="min-w-0 truncate font-mono text-xs" title={p.pagePath}>{p.pagePath}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{formatNumber(p.views)}</span>
                  </li>
                ))}
              </ul>
            )}
            {data.lockedPages > 0 ? <p className="text-micro text-muted-foreground">{formatNumber(data.lockedPages)} more {data.lockedPages === 1 ? "page is" : "pages are"} on the Content subscription.</p> : null}
          </ListCard>
          <ListCard title="What changed">
            {d ? (
              <ul className="flex flex-col gap-1.5 text-sm">
                <li>{d.headline}</li>
                {d.hasComparison ? d.movements.map((m, i) => <li key={`${m.kind}-${m.entity}-${i}`} className="text-muted-foreground">{m.detail}</li>) : <li className="text-muted-foreground">Movements appear once there are two weeks of history to compare.</li>}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing to compare yet.</p>
            )}
          </ListCard>
        </div>

        {actions.length > 0 ? (
          <ListCard title="What to do next">
            <ul className="flex flex-col divide-y">
              {actions.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <b className="block text-sm font-medium">{a.title}</b>
                    <span className="text-sm text-muted-foreground">{a.detail}</span>
                  </span>
                  {a.opensWinDialog ? (
                    <Button size="sm" variant="outline" onClick={() => setWinOpen(true)}>{a.cta}</Button>
                  ) : a.href && a.cta ? (
                    <Button asChild size="sm" variant="outline"><Link href={a.href}>{a.cta}</Link></Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </ListCard>
        ) : null}

        <ExplainCard surface="ga4" resource={data.property} />
      </>
    );
  }

  return (
    <PageShell width="wide">
      <OAuthConnectResult />
      {header}
      {status?.lastError ? <p role="status" className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-warning-on-tint"><strong>Last sync note:</strong> {status.lastError}</p> : null}
      {body}
      {winOpen ? <WhatCountsAsAWinDialog open={winOpen} onOpenChange={setWinOpen} /> : null}

      {ASK_ENABLED ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ask Peakhour about your traffic</CardTitle>
            <p className="text-sm text-muted-foreground">Answers come from this property&apos;s real Analytics and Search Console data.</p>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {["How's my website traffic and search doing?", "What should I do to get more search traffic?", "Which pages get the most visitors?"].map((q) => (
              <Button key={q} asChild variant="outline" size="sm">
                <Link href={`/dashboard/ask?q=${encodeURIComponent(q)}`}>{q}</Link>
              </Button>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <details className="rounded-lg border bg-card">
        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium">
          Connection and property <span className="font-normal text-muted-foreground">{status?.account?.name ?? status?.account?.externalId}</span>
        </summary>
        <div className="flex flex-col gap-2 border-t p-4 text-sm">
          <strong>GA4 properties</strong>
          {capQ.isError ? (
            <ErrorState what="your GA4 properties" onRetry={() => void capQ.refetch()} />
          ) : properties.length === 0 ? (
            <p className="text-muted-foreground">
              No GA4 properties found for this account.{" "}
              <a href="https://analytics.google.com" target="_blank" rel="noreferrer" className="underline">
                Open Analytics <ExternalLink aria-hidden className="inline size-3" />
              </a>
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {properties.map((p) => {
                const active = selectedPropertyId === p.propertyId;
                return (
                  <li key={p.propertyId} className="flex items-center justify-between gap-2 rounded border px-2 py-1">
                    <span>
                      <span className="font-medium">{p.displayName}</span> <span className="font-mono text-micro text-muted-foreground">{p.propertyId}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      {p.currencyCode ? <Badge variant="outline" className="text-micro">{p.currencyCode}</Badge> : null}
                      {active ? <Badge className="text-micro">Active</Badge> : (
                        <Button size="sm" variant="outline" disabled={setPropertyMut.isPending} onClick={() => setPropertyMut.mutate(p.propertyId)}>
                          {setPropertyMut.isPending && setPropertyMut.variables === p.propertyId ? "Selecting…" : "Use this"}
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </details>
    </PageShell>
  );
}
