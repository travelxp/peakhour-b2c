"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { ComposeSheetProvider } from "@/components/compose/compose-sheet-provider";
import { WhatChangedCard } from "@/components/content/what-changed-card";
import { BreakdownTable, type BreakdownColumn } from "@/components/console/breakdown-table";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ErrorState, NotAvailableYet } from "@/components/console/page-states";
import { TrendChart } from "@/components/console/trend-chart";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { useHomeSummary } from "@/hooks/use-home-summary";
import { ENGAGEMENT_CAPABLE, channelList, completeWindow, firstUnavailableReason, contentEngagements, contentViews, engagementRateOf, summaryDown, useContentNumbers, type ChannelNumbers } from "@/hooks/use-content-numbers";
import { useContentResults } from "@/hooks/use-content-results";
import { tiktokContentApi } from "@/lib/api/tiktok-content";
import { channelName } from "@/lib/channel-catalogue";
import {
  CHANNEL_PAGE,
  CONTENT_CHANNEL_KEYS,
  contentChannelKey,
  engagementRate,
  figure,
  inDayRange,
  type ContentChannelKey,
} from "@/lib/content-console";
import { reauthNotice } from "@/lib/content-comments";
import { bestPosts, resultsCsv, type PostRow } from "@/lib/content-results";
import { NOT_COUNTED, leadsCell, moneyLabel, naFromApi, ordersLabel, salesCell, salesTile, salesTrend, type ChannelCell } from "@/lib/content-results-view";

/**
 * Content Results (template T3): window and compare, five tiles, a table by channel or by post, best posts, what changed.
 * Organic only: boosts and ads are counted in Growth. A figure no endpoint gives (site visits, leads and sales per post) says why
 * instead of showing 0. Web page visits live in Website, Web pages (one home per job).
 */
export default function ContentResultsPage() {
  return (
    <Suspense fallback={null}>
      <ContentResults />
    </Suspense>
  );
}

type Seg = "channel" | "post";

function ContentResults() {
  const w = useWindow();
  const summary = useHomeSummary();
  const connected = useMemo(() => {
    if (!summary.data) return null;
    const s = new Set<ContentChannelKey>();
    for (const c of summary.data.channels) {
      const k = contentChannelKey(c.key);
      if (k && c.health !== "disconnected") s.add(k);
    }
    return s;
  }, [summary.data]);
  const numbers = useContentNumbers(w, connected);
  const cw = completeWindow(w);
  // the figures stop at yesterday when the window reaches today (as on Home)
  const upTo = cw.to < w.to ? "up to yesterday" : ""; // the span the figures cover: "vs prior N days" says its real length
  // posts of every channel that stamps results, ranked across channels, with the sales credited to each (GET /v1/content/post-results)
  const res = useContentResults(w, { limit: 50 });
  const [seg, setSeg] = useState<Seg>("channel");

  // the headline Views figure is the shared one (Content home and Home's Post views tile read the same function)
  const summaryFailed = summaryDown(summary);
  const views = contentViews(numbers, { summaryFailed, connectedKnown: connected !== null, compare: w.compare, channelName });
  const eng = contentEngagements(numbers, { compare: w.compare, channelName });
  const loading = !summaryFailed && (connected === null || numbers.some((r) => r.status === "loading"));
  // Engagements waits only for the channels that can report them
  const engLoading = !summaryFailed && (connected === null || numbers.some((r) => r.status === "loading" && ENGAGEMENT_CAPABLE.has(r.key)));
  // a channel that errored is not "no views": say which ones could not be read
  const failed = numbers.filter((r) => r.status === "error" && ENGAGEMENT_CAPABLE.has(r.key)).map((r) => channelName(r.key));
  const viewsNa = views.na ?? "";
  const engNa = summaryFailed ? "Couldn't read which channels are connected" : failed.length > 0 ? `Couldn't read engagements from ${channelList(failed)}` : firstUnavailableReason(numbers, ENGAGEMENT_CAPABLE) ?? "No channel has shared engagements yet";
  // the rate hides only when an engagement channel is partial (notes about other channels or a missing comparison do not)
  const rate = engagementRateOf(numbers);
  const sales = res.data ? salesTile(res.data) : { kind: "na" as const, reason: res.isError ? "Couldn't read sales credited to posts" : "…" };
  const trend = res.data ? salesTrend(res.data.salesByWeek) : null;

  const tt = useQuery({ queryKey: ["content-numbers", "tiktok"], enabled: connected?.has("tiktok") ?? false, staleTime: 5 * 60_000, queryFn: () => tiktokContentApi.insights() });

  const postsFailed = res.isError || tt.isError;
  const refetchPosts = () => { if (res.isError) void res.refetch(); if (tt.isError) void tt.refetch(); };

  const posts: PostRow[] = useMemo(() => {
    const out: PostRow[] = [];
    for (const p of res.data?.posts ?? []) {
      const key = contentChannelKey(p.channel);
      if (!key) continue; // a channel Content does not list is not a row here
      out.push({
        id: `${p.channel}-${p.id}`, channel: key, title: p.title, publishedAt: p.publishedAt, views: p.views, engagements: p.engagementKind === "engagement" ? p.engagement : null,
        opens: p.opens, sales: p.sales,
      });
    }
    for (const v of tt.data?.videos ?? []) {
      const at = v.createTime ? new Date(v.createTime * 1000).toISOString() : null;
      if (!inDayRange(at, w.from, w.to)) continue;
      out.push({ id: `tt-${v.id}`, channel: "tiktok", title: v.title ?? "", publishedAt: at, views: v.viewCount ?? null, engagements: null });
    }
    return out;
  }, [res.data, tt.data, w.from, w.to]);
  const best = bestPosts(posts, 3);

  const channelRows = CONTENT_CHANNEL_KEYS.map((k) => numbers.find((n) => n.key === k)).filter((r): r is ChannelNumbers => !!r);
  const channelCols: BreakdownColumn<ChannelNumbers>[] = [
    { key: "channel", header: "Channel", render: (r) => <ChannelLink k={r.key} /> },
    { key: "followers", header: "Followers", numeric: true, render: (r) => (r.followers == null ? "—" : figure(r.followers)), sortValue: (r) => r.followers ?? -1 },
    { key: "views", header: "Views", numeric: true, render: (r) => (r.status === "ok" ? (r.views == null ? "—" : figure(r.views) + (r.cut ? "+" : "")) : <span className="text-muted-foreground">{r.status === "loading" ? "…" : r.reason}{r.reauth ? <> <Link className="underline" href={reauthNotice(r.key as "facebook" | "instagram", channelName(r.key), "/dashboard/content/results").href}>Reconnect {channelName(r.key)}</Link></> : null}</span>), sortValue: (r) => r.views ?? -1 },
    { key: "engagements", header: "Engagements", numeric: true, render: (r) => (r.engagements == null ? "—" : figure(r.engagements) + (r.cut ? "+" : "")), sortValue: (r) => r.engagements ?? -1 },
    { key: "rate", header: "Eng. rate", numeric: true, render: (r) => { const v = engagementRate(r.engagements, r.views); return v == null ? "—" : `${v}%`; }, sortValue: (r) => engagementRate(r.engagements, r.views) ?? -1 },
    // nothing counts a visit from a post's link yet (the api says so): every row says it, never 0
    { key: "visits", header: "Site visits", numeric: true, render: () => <span className="text-muted-foreground">{NOT_COUNTED}</span>, sortValue: () => -1 },
    { key: "leads", header: "Leads", numeric: true, render: (r) => <Cell cell={leadsCell(res.data, res.isError, r.key)} retry={() => void res.refetch()} />, sortValue: (r) => cellSort(leadsCell(res.data, res.isError, r.key)) },
    { key: "sales", header: "Sales", numeric: true, render: (r) => <Cell cell={salesCell(res.data, res.isError, r.key)} retry={() => void res.refetch()} />, sortValue: (r) => cellSort(salesCell(res.data, res.isError, r.key)) },
  ];
  const postCols: BreakdownColumn<PostRow>[] = [
    { key: "title", header: "Post", render: (r) => <span className="line-clamp-1">{r.title || "Post with no text"}</span>, sortValue: (r) => r.title },
    { key: "channel", header: "Channel", render: (r) => <ChannelLink k={r.channel} /> },
    { key: "published", header: "Published", sortValue: (r) => r.publishedAt ?? "", render: (r) => (r.publishedAt ? r.publishedAt.slice(0, 10) : "—") },
    { key: "views", header: "Views", numeric: true, render: (r) => (r.views == null ? "—" : figure(r.views)), sortValue: (r) => r.views ?? -1 },
    { key: "engagements", header: "Engagements", numeric: true, render: (r) => (r.engagements == null ? "—" : figure(r.engagements)), sortValue: (r) => r.engagements ?? -1 },
    { key: "opens", header: "Opens", numeric: true, render: (r) => (r.opens == null ? "—" : figure(r.opens)), sortValue: (r) => r.opens ?? -1 },
    { key: "sales", header: "Sales", numeric: true, render: (r) => (r.sales ? `${moneyLabel(r.sales.money)} · ${ordersLabel(r.sales.orders)}` : "—"), sortValue: (r) => r.sales?.orders ?? -1 },
  ];
  const segs = [{ key: "channel", label: "Channel" }, { key: "post", label: "Post" }];
  const onSeg = (k: string) => setSeg(k === "post" ? "post" : "channel");

  const download = () => {
    const blob = new Blob([resultsCsv(channelRows.map((n) => ({ channel: channelName(n.key), views: n.views, engagements: n.engagements, followers: n.followers })), posts)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `content-results-${w.from}-to-${w.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PageShell width="wide">
      <PageHeader
        title="Results"
        description="What your posts earned. Organic only: boosts and ads are counted in Growth."
        actions={
          <>
            <WindowPicker />
            <Button type="button" variant="outline" onClick={download} disabled={loading}>Download CSV</Button>
          </>
        }
      />

      {summaryFailed ? <ErrorState what="your connected channels" onRetry={() => void summary.refetch()} /> : null}

      <TileGrid>
        {views.state === "loading" ? (
          <Tile label="Views" value="…" />
        ) : views.now === null ? (
          <Tile label="Views" na={viewsNa} source="channels that report views" />
        ) : (
          <Tile label="Views" value={figure(views.now) + (views.atLeast ? "+" : "")} delta={deltaOf(views.now, views.prev, { vs: cw.compareLabel })} source={[views.note ?? "channels that report views", upTo].filter(Boolean).join(" · ")} />
        )}
        {engLoading ? (
          <Tile label="Engagements" value="…" />
        ) : eng.now === null ? (
          <Tile label="Engagements" na={engNa} />
        ) : (
          <Tile label="Engagements" value={figure(eng.now) + (eng.atLeast ? "+" : "")} delta={deltaOf(eng.now, eng.prev, { vs: cw.compareLabel })} source={[eng.note, rate === null ? null : `${rate}% of views`, upTo || null].filter(Boolean).join(" · ") || undefined} />
        )}
        <Tile label="Site visits" na={res.data ? `${naFromApi(res.data.visitsReason)}. Web page visits are in Website, Web pages` : res.isError ? "Couldn't read visits from posts" : "…"} />
        {res.data?.leads ? (
          <Tile label="Leads" value={figure(res.data.leads.now)} delta={w.compare ? deltaOf(res.data.leads.now, res.data.leads.prev, { vs: w.compareLabel, asPoints: true }) : undefined} source="LinkedIn forms and buying comments" />
        ) : (
          <Tile label="Leads" na={res.data ? naFromApi(res.data.leadsReason) : res.isError ? "Couldn't read leads from posts" : "…"} />
        )}
        {sales.kind === "value" ? (
          <Tile label="Sales" value={sales.value} delta={sales.compare ? deltaOf(sales.compare.now, sales.compare.prev, { vs: w.compareLabel }) : undefined} source={`${ordersLabel(sales.orders)} · organic post links only`} />
        ) : (
          <Tile label="Sales" na={sales.reason} />
        )}
      </TileGrid>

      {res.isError ? (
        <ErrorState what="sales credited to your posts" onRetry={() => void res.refetch()} />
      ) : trend ? (
        <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="sales-week">
          <h2 id="sales-week" className="font-display text-[0.9375rem] font-semibold">Sales by week</h2>
          <TrendChart
            pillar="content"
            label="Sales"
            ariaLabel={`Sales credited to post links by week in ${w.label}, in ${trend.currency}`}
            data={trend.points}
            valueFormatter={(v) => moneyLabel([{ currency: trend.currency, amount: v.toFixed(2) }])}
          />
          {trend.omitted.length > 0 ? <p className="text-micro text-muted-foreground">Sales in {trend.omitted.join(", ")} are in the table, not the chart: two currencies are never drawn together.</p> : null}
        </section>
      ) : res.data ? (
        <NotAvailableYet what={sales.kind === "na" ? "sales by week. No order has come from a Peakhour post link yet" : "sales by week. No order was credited to a post in this window"} title="Sales by week" />
      ) : null}

      {seg === "channel" ? (
        <BreakdownTable
          caption="Results by channel"
          segs={segs}
          seg={seg}
          onSeg={onSeg}
          columns={channelCols}
          rows={channelRows}
          rowKey={(r) => r.key}
          initialSort={{ key: "views", dir: "desc" }}
        />
      ) : (
        <BreakdownTable
          caption="Results by post"
          segs={segs}
          seg={seg}
          onSeg={onSeg}
          columns={postCols}
          rows={posts}
          rowKey={(r) => r.id}
          initialSort={{ key: "views", dir: "desc" }}
          empty={postsFailed ? <ErrorState className="m-3" what="your posts" onRetry={refetchPosts} /> : <p className="p-4 text-sm text-muted-foreground">No posts from channels that share per-post numbers were published in this window.</p>}
        />
      )}

      <div className="grid gap-3.5 lg:grid-cols-2">
        <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="best-posts">
          <h2 id="best-posts" className="font-display text-[0.9375rem] font-semibold">Best posts</h2>
          {postsFailed ? (
            <ErrorState what="your best posts" onRetry={refetchPosts} />
          ) : best.length === 0 ? (
            <p className="text-sm text-muted-foreground">No post with results in this window yet. A post appears here once its channel has shared numbers for it.</p>
          ) : (
            <ul className="divide-y">
              {best.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <b className="line-clamp-1 block font-medium">{p.title || "Post with no text"}</b>
                    <span className="text-muted-foreground">{channelName(p.channel)} · {p.publishedAt?.slice(0, 10)}</span>
                  </span>
                  <span className="shrink-0 text-muted-foreground">{p.views != null ? `${figure(p.views)} views` : p.opens != null ? `${figure(p.opens)} opens` : p.engagements != null ? `${figure(p.engagements)} engagements` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <ComposeSheetProvider>
          <WhatChangedCard />
        </ComposeSheetProvider>
      </div>
    </PageShell>
  );
}

function ChannelLink({ k }: { k: ContentChannelKey }) {
  return (
    <Link href={CHANNEL_PAGE[k]} className="inline-flex items-center gap-1.5 font-medium hover:underline">
      <ChannelLogo channel={k} showName />
    </Link>
  );
}

const cellSort = (c: ChannelCell): number => (c.kind === "number" ? c.value : c.kind === "money" ? c.sales.orders : -1);

/** A channel row's Leads or Sales figure; a read that failed says so and offers a retry (never a 0), and a figure nobody counts says "Not counted". */
function Cell({ cell, retry }: { cell: ChannelCell; retry: () => void }) {
  switch (cell.kind) {
    case "number":
      return <>{figure(cell.value)}</>;
    case "money":
      return <>{moneyLabel(cell.sales.money)} · {ordersLabel(cell.sales.orders)}</>;
    case "none":
      return <span className="text-muted-foreground">{cell.text}</span>;
    case "loading":
      return <span className="text-muted-foreground">…</span>;
    case "error":
      return (
        <button type="button" className="text-muted-foreground underline" onClick={retry}>
          Couldn&apos;t read. Try again
        </button>
      );
  }
}
