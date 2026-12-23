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
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { TrendChart } from "@/components/console/trend-chart";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ActionCostShort } from "@/components/dashboard/action-cost";
import { ExplainCard } from "@/components/dashboard/explain-card";
import { statusNeedsReconnect } from "@/lib/channel-connection";
import { ListCard, NotConnected, SyncNow } from "@/components/website/website-parts";
import { useLocale } from "@/hooks/use-locale";
import { describeActionPage, stripUnsafeText } from "@/lib/search-action-page";
import { BreakdownTable } from "@/components/console/breakdown-table";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { actionsSummary, chooseGscSiteBody, SEARCH_WINDOWS, searchWindow, snapApiWindow, syncedWords } from "@/lib/website-console";
import { useRoleAbilities } from "@/hooks/use-role-abilities";
import { useSetAskEntityIds } from "@/providers/ask-context-provider";

interface ConnectionStatus {
  status?: "active" | "disconnected" | "expired" | "error" | "needs_reauth";
  lastSyncAt?: string;
  lastError?: string;
  account?: { externalId: string; name: string };
}
interface CapabilitiesResponse {
  account?: { extra?: { sites?: Array<{ siteUrl: string; permissionLevel: string }> } };
  properties?: Array<{ siteUrl: string; channel?: string }>;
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
  /** Suggestions already marked Done and left off the list (null when the api could not read them, so all are listed). */
  doneCount?: number | null;
  trend?: Array<{ date: string; clicks: number; impressions: number; ctr: number; position: number }>;
  trendWindowDays?: number;
  /** The window the totals and chart cover, in days. */
  windowDays?: number;
  /** The raw top searches by clicks, from the newest 28-day slice (not the picker's window). */
  topSearches?:
    | { state: "ready"; windowDays: number; rows: Array<{ query: string; clicks: number; impressions: number; ctr: number; position: number }> }
    | { state: "none" }
    | { state: "read_failed" };
}

const ACTION_LABEL: Record<ActionType, string> = { win_the_click: "Win the click", improve_ranking: "Improve ranking", create_content: "Create content", double_down: "Double down" };
const MOVEMENT_WORD: Record<MovementKind, string> = { new_winner: "New winner", rising: "Rising", slipped: "Slipped", dropped: "Dropped", falling: "Falling" };

function HealthLink({ url, title }: { url: string; title?: string }) {
  const page = describeActionPage(url);
  const text = title ? stripUnsafeText(title) : (page?.label ?? stripUnsafeText(url));
  if (!page) return <span className="truncate font-mono text-xs text-muted-foreground">{text}</span>;
  return <a href={page.href} target="_blank" rel="noopener noreferrer" className="truncate font-mono text-xs underline" title={page.href}>{text}</a>;
}

function ActionRow({ n, a, property, onDone, donePending, canMark }: { n: number; a: SearchAction; property?: string; onDone: (() => void) | null; donePending: boolean; canMark: boolean }) {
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
      {canMark && onDone ? <Button size="sm" variant="outline" onClick={onDone} disabled={donePending} aria-label={`Mark done: ${a.headline}`}>Done</Button> : null}
    </li>
  );
}

function TopSearches({ data, onRetry }: { data: SearchInsightsResponse["topSearches"]; onRetry: () => void }) {
  const { formatNumber } = useLocale();
  if (!data) return <ListCard title="Top searches"><p className="text-sm text-muted-foreground">Not available yet: this api did not send the table.</p></ListCard>;
  if (data.state === "read_failed") return <ListCard title="Top searches"><ErrorState what="the top searches" onRetry={onRetry} /></ListCard>;
  if (data.state === "none") return <ListCard title="Top searches"><p className="text-sm text-muted-foreground">No search data has been synced yet. The table appears after the first sync.</p></ListCard>;
  return (
    <BreakdownTable<NonNullable<Extract<SearchInsightsResponse["topSearches"], { state: "ready" }>>["rows"][number]>
      caption={`Top searches · Google's latest ${data.windowDays} days, whatever window is picked above`}
      rows={data.rows}
      rowKey={(r) => r.query}
      initialSort={{ key: "clicks", dir: "desc" }}
      empty={<p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No searches yet.</p>}
      columns={[
        { key: "query", header: "Search", render: (r) => <span className="break-words">{r.query}</span>, sortValue: (r) => r.query },
        { key: "clicks", header: "Clicks", numeric: true, render: (r) => formatNumber(r.clicks) },
        { key: "impressions", header: "Times shown", numeric: true, render: (r) => formatNumber(r.impressions) },
        { key: "ctr", header: "Click rate", numeric: true, render: (r) => `${(r.ctr * 100).toFixed(1)}%` },
        { key: "position", header: "Position", numeric: true, render: (r) => r.position.toFixed(1), sortValue: (r) => r.position },
      ]}
    />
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
  const win = useWindow();
  // A comparison needs the window and the one before it in the series, so twice the days are asked for (the api offers 7, 14, 28, 56 and 90).
  const askedDays = snapApiWindow(win.compare ? win.days * 2 : win.days, SEARCH_WINDOWS);
  const insightsQ = useQuery({
    queryKey: ["search-insights", property ?? "default", askedDays],
    queryFn: () => {
      const q = new URLSearchParams();
      if (property) q.set("siteUrl", property);
      q.set("window", String(askedDays));
      return api.get<SearchInsightsResponse>(`/v1/content/search-insights?${q.toString()}`);
    },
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
  // Connected with no site chosen: the verified sites are offered here, and the choice is the one the sync reads (`config.properties[]`, the first as default).
  const chooseMut = useMutation({
    mutationFn: (siteUrl: string) => api.put("/v1/integrations/google_search_console/gsc-properties", chooseGscSiteBody(capQ.data?.properties ?? [], siteUrl, sites.map((s) => s.siteUrl))),
    onSuccess: () => {
      toast.success("Site chosen. Numbers will fill in after the next sync.");
      void qc.invalidateQueries({ queryKey: ["integration-cap"] });
      void qc.invalidateQueries({ queryKey: ["integration-status"] });
      void qc.invalidateQueries({ queryKey: ["search-insights"] });
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not choose that site"),
  });
  // Done leaves the suggestion off the list for 90 days (the api keeps it per business); the toast offers the way back for a mistaken press.
  // The site is captured in the variables when Done is pressed and sent again on undo, so an undo after the property picker moved still reaches the same row (the api resolves the property too).
  const doneMut = useMutation({
    mutationFn: ({ query, siteUrl, undo }: { query: string; siteUrl?: string; undo?: boolean }) => api.post(undo ? "/v1/content/search-insights/undo-done" : "/v1/content/search-insights/done", { query, siteUrl }),
    onSuccess: (_r, v) => {
      void qc.invalidateQueries({ queryKey: ["search-insights"] });
      void qc.invalidateQueries({ queryKey: ["search-insights-done"] });
      if (!v.undo) toast.success("Marked done.", { action: { label: "Undo", onClick: () => doneMut.mutate({ query: v.query, siteUrl: v.siteUrl, undo: true }) } });
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not save that. Try again."),
  });
  const [showDone, setShowDone] = useState(false);
  // a viewer reads: the api refuses a viewer's writes (viewerReadOnly), so the buttons are not drawn for one
  // ★ A viewer is hidden from Done; while the organisations are still loading nothing is known, so the button is not hidden (no flash), and the api refuses a viewer write anyway.
  const canMark = useRoleAbilities().canEdit !== false;
  const doneListQ = useQuery({
    queryKey: ["search-insights-done", property ?? "default"],
    queryFn: () => api.get<{ items: Array<{ query: string; headline: string; doneAt: string }> }>(`/v1/content/search-insights/done${property ? `?siteUrl=${encodeURIComponent(property)}` : ""}`),
    enabled: working && showDone,
    refetchOnWindowFocus: false,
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
            <WindowPicker />
            <SyncNow onSync={() => syncMut.mutate()} pending={syncMut.isPending} syncedText={syncedWords(status?.lastSyncAt, (iso) => formatDateTime(iso))} />
          </>
        ) : undefined
      }
    />
  );

  if (statusQ.isPending) return <PageShell width="wide">{header}<LoadingState shape="tiles" label="Loading Google search" /></PageShell>;
  if (statusQ.isError) return <PageShell width="wide">{header}<ErrorState what="your Search Console connection" onRetry={() => void statusQ.refetch()} /></PageShell>;
  if (!working) return <PageShell width="wide">{header}<NotConnected what="Google Search Console" expired={statusNeedsReconnect(status?.status)} /></PageShell>;

  let body: React.ReactNode;
  if (insightsQ.isPending) body = <LoadingState shape="tiles" label="Loading your search numbers" />;
  else if (insightsQ.isError || !data) body = <ErrorState what="your search numbers" reason="This is usually temporary." onRetry={() => void insightsQ.refetch()} />;
  // The chooser needs the verified sites: they come from the capabilities read, which runs beside the insights read and may answer later or fail.
  else if (!data.configured && capQ.isPending) body = <LoadingState shape="tiles" label="Loading your verified sites" />;
  else if (!data.configured && capQ.isError) body = <ErrorState what="your verified Search Console sites" onRetry={() => void capQ.refetch()} />;
  else if (!data.configured && sites.length === 0) body = <EmptyState title="No verified site yet" text="Google Search Console is connected, but this Google account has no verified Search Console site yet. Verify your site in Search Console; it appears here within the hour, with no need to reconnect." action={<Button asChild size="sm"><Link href="/dashboard/integrations">Go to Connected accounts</Link></Button>} />;
  else if (!data.configured) body = (
    <ListCard title="Connected · choose a site">
      <p className="text-sm text-muted-foreground">Google Search Console is connected. Choose which verified site to track to start seeing insights.</p>
      <ul className="flex flex-col gap-1">
        {sites.map((s) => (
          <li key={s.siteUrl} className="flex items-center justify-between gap-2 rounded border px-2 py-1">
            <span className="font-mono text-xs">{s.siteUrl}</span>
            <Button size="sm" variant="outline" disabled={chooseMut.isPending} onClick={() => chooseMut.mutate(s.siteUrl)}>Use this site</Button>
          </li>
        ))}
      </ul>
    </ListCard>
  );
  else if (data.pending) body = <EmptyState title="Gathering your data" text="Search Console is connected and the first sync is on its way. Check back shortly, or press Sync now." />;
  else {
    const dg = data.digest;
    const w = searchWindow(data.trend, win.days, win.compare);
    const cur = w.current;
    const prior = w.prior;
    const vs = `vs the ${win.days} before`;
    const chartData = w.days.map((t) => ({ date: t.date, value: t.clicks }));
    const windowWords = w.covered > 0 ? `last ${w.covered} days of data` : "no days yet";
    const tileNa = "No figure yet";
    body = (
      <>
        <TileGrid>
          <Tile label="Clicks" value={cur ? formatNumber(cur.clicks) : undefined} na={cur ? undefined : tileNa} delta={cur && prior ? deltaOf(cur.clicks, prior.clicks, { vs }) : undefined} source={`clicks from Google search to your site · ${windowWords}`} />
          <Tile label="Times shown" value={cur ? formatNumber(cur.impressions) : undefined} na={cur ? undefined : tileNa} delta={cur && prior ? deltaOf(cur.impressions, prior.impressions, { vs }) : undefined} source="times your site appeared in results" />
          <Tile label="Click rate" value={cur?.ratePct != null ? `${cur.ratePct.toFixed(1)}%` : undefined} na={cur?.ratePct == null ? "Nothing was shown, so there is no rate" : undefined} delta={cur?.ratePct != null && prior?.ratePct != null ? deltaOf(cur.ratePct, prior.ratePct, { asPoints: true, vs: `points ${vs}` }) : undefined} source="clicks ÷ times shown" />
          <Tile label="Average position" value={cur?.position != null ? cur.position.toFixed(1) : undefined} na={cur?.position == null ? "No position yet" : undefined} delta={cur?.position != null && prior?.position != null ? deltaOf(cur.position, prior.position, { higherIsBetter: false, asPoints: true, vs: `places ${vs}` }) : undefined} source="lower is better · 1 is the top result" />
        </TileGrid>
        {win.compare && !prior ? <p className="text-micro text-muted-foreground">There are not {win.days * 2} days of unbroken data yet, so there is nothing to compare this window with.</p> : null}

        <ListCard title="Clicks by day" aside={windowWords}>
          {chartData.length === 0 ? <p className="text-sm text-muted-foreground">No daily figures yet.</p> : (
            <TrendChart pillar="presence" label="Clicks" data={chartData} valueFormatter={(v) => formatNumber(v)} ariaLabel={`Clicks from Google by day, ${windowWords}.`} />
          )}
        </ListCard>

        <ListCard title="What to do next" aside={[actionsSummary(data.actions, formatNumber, data.locked), data.siteUrl].filter(Boolean).join(" · ") || undefined}>
          {data.actions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No actions right now. Once your pages gather enough search impressions, the highest-impact things to do appear here.</p>
          ) : (
            <ul className="flex flex-col divide-y">{data.actions.map((a, i) => <ActionRow key={`${a.query}-${i}`} n={i + 1} a={a} property={data.siteUrl ?? property} canMark={canMark} donePending={doneMut.isPending && doneMut.variables?.query === a.query && !doneMut.variables?.undo} onDone={() => doneMut.mutate({ query: a.query, siteUrl: data.siteUrl ?? property })} />)}</ul>
          )}
          {data.doneCount === null ? (
            <p className="text-sm text-muted-foreground">Couldn&apos;t read what you marked done, so every suggestion is listed. <button type="button" className="underline" onClick={() => void insightsQ.refetch()}>Try again</button></p>
          ) : (data.doneCount ?? 0) > 0 ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm text-muted-foreground">{data.doneCount} marked done · <button type="button" className="underline" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>{showDone ? "Hide them" : "Show them"}</button></p>
              {showDone ? (
                doneListQ.isPending ? <p className="text-sm text-muted-foreground">Reading…</p>
                : doneListQ.isError ? <ErrorState what="what you marked done" onRetry={() => void doneListQ.refetch()} />
                : (
                  <ul className="flex flex-col divide-y text-sm">
                    {doneListQ.data.items.map((i) => (
                      <li key={i.query} className="flex items-center justify-between gap-3 py-1.5">
                        <span className="min-w-0 break-words">{i.headline || i.query}</span>
                        {canMark ? <Button size="sm" variant="outline" disabled={doneMut.isPending && doneMut.variables?.query === i.query} onClick={() => doneMut.mutate({ query: i.query, siteUrl: data.siteUrl ?? property, undo: true })}>Put back</Button> : null}
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
            </div>
          ) : null}
          {data.locked > 0 ? <p className="text-micro text-muted-foreground"><b>{data.locked} more</b> ranked actions are ready on the Content subscription. <Link className="underline" href="/dashboard/settings/billing">See subscriptions</Link></p> : null}
        </ListCard>

        <TopSearches data={data.topSearches} onRetry={() => void insightsQ.refetch()} />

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
