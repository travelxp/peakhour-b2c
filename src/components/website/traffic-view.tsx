"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BreakdownTable } from "@/components/console/breakdown-table";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { TrendChart } from "@/components/console/trend-chart";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ExplainCard } from "@/components/dashboard/explain-card";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { WhatCountsAsAWinDialog } from "@/components/growth/what-counts-as-a-win-dialog";
import { statusNeedsReconnect } from "@/lib/channel-connection";
import { ListCard, NotConnected, SyncNow } from "@/components/website/website-parts";
import { useAnalyticsInsights, ANALYTICS_INSIGHTS_KEY, type Ga4Channel } from "@/hooks/use-analytics-insights";
import { useLocale } from "@/hooks/use-locale";
import { growthApi } from "@/lib/api/growth";
import { analyticsActions } from "@/lib/analytics-actions";
import { compareValue, countedIn, ordersTile, snapApiWindow, sourceLabel, syncedWords, TRAFFIC_WINDOWS } from "@/lib/website-console";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { useSetAskEntityIds } from "@/providers/ask-context-provider";

interface ConnectionStatus {
  provider: string;
  status?: "active" | "disconnected" | "expired" | "error" | "needs_reauth";
  lastSyncAt?: string;
  lastError?: string;
  account?: { externalId: string; name: string };
}

interface CapabilitiesResponse {
  capabilities: Record<string, unknown> | null;
  account?: { extra?: { properties?: Array<{ propertyId: string; displayName: string; currencyCode?: string }> } };
}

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
  const win = useWindow();
  const askedDays = snapApiWindow(win.days, TRAFFIC_WINDOWS);
  const insightsQ = useAnalyticsInsights(selectedPropertyId, isWorking, { windowDays: askedDays, compare: win.compare });
  const winQ = useQuery({ queryKey: ["growth-settings"], queryFn: () => growthApi.settings(), staleTime: 5 * 60_000, refetchOnWindowFocus: false });
  const [winOpen, setWinOpen] = useState(false);

  const header = (
    <PageHeader
      title="Traffic"
      description="Who visits your site, where they come from and what they read. Numbers come from your Google Analytics, over the window you pick."
      actions={isWorking ? <><WindowPicker /><SyncNow onSync={() => syncMut.mutate()} pending={syncMut.isPending} syncedText={syncedWords(status?.lastSyncAt, (iso) => formatDateTime(iso))} /></> : undefined}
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
        <NotConnected what="Google Analytics 4" expired={statusNeedsReconnect(status?.status)} />
      </PageShell>
    );
  }

  const data = insightsQ.data;
  const funnel = data?.funnel;
  const d = data?.digest;
  const trend = data?.trend ?? [];
  // The window the api actually used (it may be wider than the picker: 7, 28, 30 or 90 days), and the one before it when asked.
  const usedDays = data?.windowDays ?? askedDays;
  const vs = `vs the ${usedDays} before`;
  const cmp = (key: string) => compareValue(win.compare ? data?.compare : undefined, key);
  const cmpNote = win.compare && data?.compare && !data.compare.available ? "There is no earlier window to compare with yet." : null;
  const winDefinition = winQ.data?.settings.winDefinition;
  const winKnown = winQ.data !== undefined;
  const somethingCounts = winDefinition !== undefined || (funnel?.conversions ?? 0) > 0;
  const winConfigured = winKnown ? somethingCounts : true;
  const showGa4Conversions = winDefinition === undefined ? (funnel?.conversions ?? 0) > 0 : winDefinition.source === "analytics_key_event";
  const actions = data && data.configured && !data.pending ? analyticsActions(data, { winConfigured }) : [];
  const windowWords = data?.period ?? `last ${usedDays} days`;
  const orders = ordersTile(data?.ordersMatched);

  let body: React.ReactNode;
  if (insightsQ.isPending) body = <LoadingState shape="tiles" label="Loading your analytics" />;
  else if (insightsQ.isError || !data) body = <ErrorState what="your analytics" reason="Try a sync from Connection and property below." onRetry={() => void insightsQ.refetch()} />;
  else if (!data.configured) body = <EmptyState title="No GA4 property is selected yet" text="Pick one under Connection and property below to start seeing your numbers." />;
  else if (data.pending) body = <EmptyState title="Your data is still syncing" text="The funnel, trend and top pages appear here shortly." />;
  else {
    const channels = data.channels ?? [];
    const chartData = trend.map((t) => ({ date: t.date, value: t.sessions }));
    body = (
      <>
        <TileGrid>
          <Tile label="People" value={funnel ? formatNumber(funnel.totalUsers) : undefined} na={funnel ? undefined : "No figure yet"} delta={funnel ? deltaOf(funnel.totalUsers, cmp("totalUsers"), { vs }) : undefined} source={`different visitors · Google Analytics · ${windowWords}`} />
          <Tile label="Visits" value={funnel ? formatNumber(funnel.sessions) : undefined} na={funnel ? undefined : "No figure yet"} delta={funnel ? deltaOf(funnel.sessions, cmp("sessions"), { vs }) : undefined} source={`all visits · Google Analytics · ${windowWords}`} />
          <Tile
            label="Stayed and read"
            value={funnel ? `${funnel.engagementRatePct}%` : undefined}
            na={funnel ? undefined : "No figure yet"}
            delta={funnel ? deltaOf(funnel.engagementRatePct, cmp("engagementRatePct"), { asPoints: true, vs: `points ${vs}` }) : undefined}
            source="visits that lasted or read more than one page · Google Analytics"
          />
          {showGa4Conversions && funnel ? <Tile label="Outcomes" value={formatNumber(funnel.conversions)} delta={deltaOf(funnel.conversions, cmp("conversions"), { vs })} source="what you count as a win · Google Analytics" /> : <Tile label="Orders from the site" value={orders.value !== undefined ? formatNumber(orders.value) : undefined} na={orders.na} source={orders.source} />}
        </TileGrid>
        {cmpNote ? <p className="text-micro text-muted-foreground">{cmpNote}</p> : null}

        <ListCard title="Visits by day" aside={windowWords}>
          {chartData.length === 0 ? (
            <p className="text-sm text-muted-foreground">No daily figures yet.</p>
          ) : (
            <TrendChart
              pillar="presence"
              label="Visits"
              data={chartData}
              ariaLabel={`Visits by day, ${windowWords}.`}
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
