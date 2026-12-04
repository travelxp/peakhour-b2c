"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { TrendChart } from "@/components/console/trend-chart";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ActionCostShort } from "@/components/dashboard/action-cost";
import { ExplainCard } from "@/components/dashboard/explain-card";
import { ListCard, NotConnected, SyncNow } from "@/components/website/website-parts";
import { useLocale } from "@/hooks/use-locale";
import { splitPeriods } from "@/lib/period-series";
import { describeActionPage, stripUnsafeText } from "@/lib/search-action-page";
import { clickRatePct, syncedWords } from "@/lib/website-console";
import { useSetAskEntityIds } from "@/providers/ask-context-provider";

interface ConnectionStatus {
  status?: "active" | "disconnected" | "expired" | "error";
  lastSyncAt?: string;
  lastError?: string;
  account?: { externalId: string; name: string };
}
interface CapabilitiesResponse {
  account?: { extra?: { sites?: Array<{ siteUrl: string; permissionLevel: string }> } };
  properties?: Array<{ siteUrl: string }>;
}
type ActionType = "win_the_click" | "improve_ranking" | "create_content" | "double_down";
interface SearchAction {
  type: ActionType;
  query: string;
  clicks: number;
  impressions: number;
  ctrPct: number;
  position: number;
  impact: "high" | "medium" | "low";
  estMonthlyClicks: number;
  headline: string;
  detail: string;
  recommendation: string;
  url?: string;
}
type MovementKind = "new_winner" | "slipped" | "dropped" | "rising" | "falling";
interface HealthIssue { kind: string; url: string; title?: string; detail: string; recommendation: string }
interface SearchInsightsResponse {
  connected: boolean;
  configured: boolean;
  pending: boolean;
  siteUrl?: string;
  totals?: { clicks: number; impressions: number; avgPosition: number; queries: number };
  digest?: {
    hasComparison: boolean;
    headline: string;
    trend: { clicks: { now: number; prev: number }; impressions: { now: number; prev: number }; avgPosition: { now: number; prev: number } };
    movements: Array<{ kind: MovementKind; query: string; detail: string }>;
  };
  health?: { checked: number; indexed: number; notIndexed: number; issues: HealthIssue[]; summary: string };
  actions: SearchAction[];
  locked: number;
  trend?: Array<{ date: string; clicks: number; impressions: number; ctr: number; position: number }>;
  trendWindowDays?: number;
}

const ACTION_LABEL: Record<ActionType, string> = { win_the_click: "Win the click", improve_ranking: "Improve ranking", create_content: "Create content", double_down: "Double down" };
const MOVEMENT_WORD: Record<MovementKind, string> = { new_winner: "New winner", rising: "Rising", slipped: "Slipped", dropped: "Dropped", falling: "Falling" };
const VS_WEEK = "vs about a week ago";

function HealthLink({ url, title }: { url: string; title?: string }) {
  const page = describeActionPage(url);
  const text = title ? stripUnsafeText(title) : (page?.label ?? stripUnsafeText(url));
  if (!page) return <span className="truncate font-mono text-xs text-muted-foreground">{text}</span>;
  return <a href={page.href} target="_blank" rel="noopener noreferrer" className="truncate font-mono text-xs underline" title={page.href}>{text}</a>;
}

function ActionRow({ n, a, property }: { n: number; a: SearchAction; property?: string }) {
  const page = describeActionPage(a.url, property);
  const { formatNumber } = useLocale();
  return (
    <li className="flex flex-wrap items-start gap-3 py-2.5">
      <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">{n}</span>
      <span className="min-w-0 flex-1">
        <b className="block text-sm font-medium">{a.headline}</b>
        <span className="block text-sm text-muted-foreground">{a.detail}</span>
        <span className="block text-sm"><span className="font-medium">Do this: </span>{a.recommendation}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-micro text-muted-foreground">
          <Badge variant="outline" className="text-micro">{ACTION_LABEL[a.type]}</Badge>
          <span>{a.impact} impact</span>
          <span>Position {a.position}</span>
          <span>{formatNumber(a.impressions)} times shown</span>
          <span>{a.ctrPct}% click rate</span>
          {a.estMonthlyClicks > 0 ? <span className="text-foreground">about +{formatNumber(a.estMonthlyClicks)} clicks a month</span> : null}
        </span>
        {page ? (
          <a href={page.href} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-flex max-w-full items-center gap-1 text-sm underline" title={page.href}>
            <span className="truncate font-mono text-xs">{page.foreignHost ?? ""}{page.label}</span>
            <ExternalLink aria-hidden className="size-3 shrink-0" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
      </span>
      {a.type === "create_content" ? (
        <Button asChild size="sm" variant="outline">
          <Link href="/dashboard/website/pages">Write in Web pages<ActionCostShort action="webPages" prefix=" · " /> each</Link>
        </Button>
      ) : null}
    </li>
  );
}

/** Website › Google search (T3): Search Console, in the Console's results template. */
export function SearchView() {
  const qc = useQueryClient();
  const { formatNumber, formatDateTime } = useLocale();
  const [property, setProperty] = useState<string | undefined>(undefined);
  const statusQ = useQuery({ queryKey: ["integration-status", "google_search_console"], queryFn: () => api.get<ConnectionStatus>("/v1/integrations/google_search_console/status"), refetchOnWindowFocus: false });
  const working = statusQ.data?.status === "active" || statusQ.data?.status === "error";
  const capQ = useQuery({ queryKey: ["integration-cap", "google_search_console"], queryFn: () => api.get<CapabilitiesResponse>("/v1/integrations/google_search_console/capabilities"), enabled: working, refetchOnWindowFocus: false });
  const insightsQ = useQuery({
    queryKey: ["search-insights", property ?? "default"],
    queryFn: () => api.get<SearchInsightsResponse>(`/v1/content/search-insights${property ? `?siteUrl=${encodeURIComponent(property)}` : ""}`),
    enabled: working,
    refetchOnWindowFocus: false,
  });
  const syncMut = useMutation({
    mutationFn: () => api.post("/v1/integrations/google_search_console/sync", {}),
    onSuccess: () => {
      toast.success("Sync started. Your numbers are refreshing.");
      void qc.invalidateQueries({ queryKey: ["integration-status"] });
      void qc.invalidateQueries({ queryKey: ["search-insights"] });
    },
    onError: (e: Error) => toast.error(e.message ?? "Sync failed"),
  });
  useSetAskEntityIds({ siteUrl: insightsQ.data?.siteUrl ?? property });

  const status = statusQ.data;
  const sites = capQ.data?.account?.extra?.sites ?? [];
  const selectable = (capQ.data?.properties ?? []).map((p) => p.siteUrl).filter(Boolean);
  const data = insightsQ.data;

  const header = (
    <PageHeader
      title="Google search"
      description="How often Google shows your site, how many people click, and what to fix next. Numbers come from Google Search Console, which runs about 2 days behind."
      actions={
        working ? (
          <>
            {selectable.length > 1 ? (
              <Select value={property ?? "__default__"} onValueChange={(v) => setProperty(v === "__default__" ? undefined : v)}>
                <SelectTrigger className="w-55" aria-label="Property"><SelectValue placeholder="Property" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__default__">Default property</SelectItem>
                  {selectable.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : null}
            <SyncNow onSync={() => syncMut.mutate()} pending={syncMut.isPending} syncedText={syncedWords(status?.lastSyncAt, (iso) => formatDateTime(iso))} />
          </>
        ) : undefined
      }
    />
  );

  if (statusQ.isPending) return <PageShell width="wide">{header}<LoadingState shape="tiles" label="Loading Google search" /></PageShell>;
  if (statusQ.isError) return <PageShell width="wide">{header}<ErrorState what="your Search Console connection" onRetry={() => void statusQ.refetch()} /></PageShell>;
  if (!working) return <PageShell width="wide">{header}<NotConnected what="Google Search Console" expired={status?.status === "expired"} /></PageShell>;

  let body: React.ReactNode;
  if (insightsQ.isPending) body = <LoadingState shape="tiles" label="Loading your search numbers" />;
  else if (insightsQ.isError || !data) body = <ErrorState what="your search numbers" reason="This is usually temporary." onRetry={() => void insightsQ.refetch()} />;
  else if (!data.configured) body = <EmptyState title="Finish setup" text={sites.length === 0 ? "This Google account has no verified Search Console site yet. Verify your site in Search Console; it appears here within the hour." : "Pick which verified property to track from Connected accounts."} action={<Button asChild size="sm"><Link href="/dashboard/integrations">Go to Connected accounts</Link></Button>} />;
  else if (data.pending) body = <EmptyState title="Gathering your data" text="Search Console is connected and the first sync is on its way. Check back shortly, or press Sync now." />;
  else {
    const dg = data.digest;
    const cmp = dg?.hasComparison ? dg : null;
    const totals = dg?.trend;
    const rate = totals ? clickRatePct(totals.clicks.now, totals.impressions.now) : null;
    const ratePrior = totals ? clickRatePct(totals.clicks.prev, totals.impressions.prev) : null;
    const clicksCompare = splitPeriods(data.trend as unknown as Array<{ date: string; [k: string]: string | number }> | undefined, "clicks", 28);
    const chartData = clicksCompare ? clicksCompare.rows.map((r) => ({ date: r.date, value: r.current, prior: r.previous })) : (data.trend ?? []).map((t) => ({ date: t.date, value: t.clicks }));
    const windowWords = data.trendWindowDays ? `last ${data.trendWindowDays} days` : "its latest 28 days";
    const tileNa = "No figure yet";
    body = (
      <>
        <TileGrid>
          <Tile label="Clicks" value={totals ? formatNumber(totals.clicks.now) : undefined} na={totals ? undefined : tileNa} delta={cmp ? deltaOf(cmp.trend.clicks.now, cmp.trend.clicks.prev, { vs: VS_WEEK }) : undefined} source="clicks from Google search to your site" />
          <Tile label="Times shown" value={totals ? formatNumber(totals.impressions.now) : undefined} na={totals ? undefined : tileNa} delta={cmp ? deltaOf(cmp.trend.impressions.now, cmp.trend.impressions.prev, { vs: VS_WEEK }) : undefined} source="times your site appeared in results" />
          <Tile label="Click rate" value={rate !== null ? `${rate.toFixed(1)}%` : undefined} na={rate === null ? "Nothing was shown, so there is no rate" : undefined} delta={cmp && rate !== null ? deltaOf(rate, ratePrior, { asPoints: true, vs: `points ${VS_WEEK}` }) : undefined} source="clicks ÷ times shown" />
          <Tile label="Average position" value={totals && totals.avgPosition.now ? totals.avgPosition.now.toFixed(1) : undefined} na={totals && totals.avgPosition.now ? undefined : "No position yet"} delta={cmp && cmp.trend.avgPosition.prev ? deltaOf(cmp.trend.avgPosition.now, cmp.trend.avgPosition.prev, { higherIsBetter: false, asPoints: true, vs: `places ${VS_WEEK}` }) : undefined} source="lower is better · 1 is the top result" />
        </TileGrid>

        <ListCard title="Clicks by day" aside={clicksCompare ? "dashed: the 28 days before" : windowWords}>
          {chartData.length === 0 ? <p className="text-sm text-muted-foreground">No daily figures yet.</p> : (
            <TrendChart pillar="presence" label="Clicks" priorLabel="The 28 days before" data={chartData} valueFormatter={(v) => formatNumber(v)} ariaLabel={clicksCompare ? `Clicks from Google by day. ${formatNumber(clicksCompare.currentTotal)} in the last 28 days, against ${formatNumber(clicksCompare.previousTotal)} in the 28 before.` : `Clicks from Google by day, ${windowWords}.`} />
          )}
        </ListCard>

        <ListCard title="What to do next" aside={data.siteUrl}>
          {data.actions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No actions right now. Once your pages gather enough search impressions, the highest-impact things to do appear here.</p>
          ) : (
            <ul className="flex flex-col divide-y">{data.actions.map((a, i) => <ActionRow key={`${a.query}-${i}`} n={i + 1} a={a} property={data.siteUrl ?? property} />)}</ul>
          )}
          {data.locked > 0 ? <p className="text-micro text-muted-foreground"><b>{data.locked} more</b> ranked actions are ready on the Content subscription. <Link className="underline" href="/dashboard/settings/billing">See subscriptions</Link></p> : null}
        </ListCard>

        <NotAvailableYet what="the Top searches table (searches, clicks, times shown, click rate and position for every search); the api sends only the ranked worklist above" />

        <div className="grid items-start gap-3.5 lg:grid-cols-2">
          <ListCard title="Site health" aside="from Google's URL inspection">
            {data.health && data.health.checked > 0 ? (
              <>
                <p className="text-sm">{data.health.summary}</p>
                <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                  <span><b className="text-foreground">{data.health.indexed}</b> on Google</span>
                  {data.health.notIndexed > 0 ? <span className="text-destructive-on-tint"><b>{data.health.notIndexed}</b> not on Google</span> : null}
                  <span><b className="text-foreground">{data.health.checked}</b> pages checked</span>
                </p>
                <ul className="flex flex-col gap-2">
                  {data.health.issues.map((iss, i) => (
                    <li key={`${iss.kind}-${iss.url}-${i}`} className="rounded-md border p-2.5">
                      <div className="flex items-start justify-between gap-2"><HealthLink url={iss.url} title={iss.title} /><StatusPill tone="high">Fix soon</StatusPill></div>
                      <p className="mt-1 text-sm text-muted-foreground">{iss.detail}</p>
                      <p className="text-sm"><span className="font-medium">Do this: </span>{iss.recommendation}</p>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="text-sm text-muted-foreground">No pages have been checked yet.</p>}
          </ListCard>
          <ListCard title="What changed">
            {dg ? (
              <ul className="flex flex-col gap-1.5 text-sm">
                <li>{dg.headline}</li>
                {dg.hasComparison ? dg.movements.map((m, i) => <li key={`${m.kind}-${m.query}-${i}`} className="text-muted-foreground"><span className="sr-only">{MOVEMENT_WORD[m.kind]}: </span>{m.detail}</li>) : <li className="text-muted-foreground">Movements appear once there is a week of history to compare.</li>}
              </ul>
            ) : <p className="text-sm text-muted-foreground">Nothing to compare yet.</p>}
          </ListCard>
        </div>
        <ExplainCard surface="gsc" resource={data.siteUrl} />
      </>
    );
  }

  return (
    <PageShell width="wide">
      {header}
      {status?.lastError ? <p role="status" className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-warning-on-tint"><strong>Last sync note:</strong> {status.lastError}</p> : null}
      {body}
      <details className="rounded-lg border bg-card">
        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium">Connection and properties <span className="font-normal text-muted-foreground">{status?.account?.name ?? status?.account?.externalId}</span></summary>
        <div className="flex flex-col gap-2 border-t p-4 text-sm">
          <strong>Verified properties</strong>
          {capQ.isError ? <ErrorState what="your verified properties" onRetry={() => void capQ.refetch()} /> : sites.length === 0 ? (
            <p className="text-muted-foreground">No verified Search Console site for this account yet. Once you verify one, it appears here within the hour. <a href="https://search.google.com/search-console" target="_blank" rel="noreferrer" className="underline">Verify a domain <ExternalLink aria-hidden className="inline size-3" /></a></p>
          ) : (
            <ul className="flex flex-col gap-1">
              {sites.map((s) => (
                <li key={s.siteUrl} className="flex items-center justify-between gap-2 rounded border px-2 py-1">
                  <span className="font-mono text-xs">{s.siteUrl}</span>
                  <span className="flex items-center gap-2"><Badge variant="outline" className="text-micro">{s.permissionLevel}</Badge>{data?.siteUrl === s.siteUrl ? <Badge className="text-micro">Active</Badge> : null}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </PageShell>
  );
}
