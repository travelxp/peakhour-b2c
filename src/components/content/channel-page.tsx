"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { ComposeSheetProvider } from "@/components/compose/compose-sheet-provider";
import { ChannelLogo } from "@/components/console/channel-logo";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { TrendChart } from "@/components/console/trend-chart";
import { TabsStrip } from "@/components/console/tabs-strip";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { channelName } from "@/lib/channel-catalogue";
import { completeWindow, useContentNumbers } from "@/hooks/use-content-numbers";
import { useHomeSummary } from "@/hooks/use-home-summary";
import { useContentResults, useFollowerSeries } from "@/hooks/use-content-results";
import { CONTENT_CHANNEL_KEYS, contentChannelKey, figure, type ContentChannelKey } from "@/lib/content-console";
import { CONTENT_COMMENTS } from "@/lib/content-nav";
import { GROWTH_HOME } from "@/lib/growth-v2-nav";
import { followerTile, moneyLabel, naFromApi, ordersLabel } from "@/lib/content-results-view";

/** Channels a post can be boosted on from Growth. */
const BOOSTABLE: readonly string[] = ["linkedin", "facebook", "instagram", "x", "tiktok"];

export interface ChannelSection {
  key: string;
  label: string;
  /** A count beside the label ("Issues 26"). */
  count?: number | string;
}

/** The section a `?tab=` value opens, or null when it names none (Overview, or an old link such as `?tab=boost`). */
export function sectionOf(sections: readonly ChannelSection[], tab: string | null): string | null {
  return sections.find((x) => x.key === tab)?.key ?? null;
}

/** Channels whose comments are answered in Content, Comments. */
const COMMENT_CHANNELS: readonly string[] = ["linkedin", "instagram", "facebook", "x"];

/**
 * The channel page frame (template T4, MAP content-channel): back link, the channel's name and logo, the window, an Overview tab and the
 * channel's own tab (its posts and tools). It holds the page's one New post sheet, above the header, because `headerActions` carries a
 * New post button too. `channel` is a catalogue key; channels without numbers (Threads, WhatsApp) get the frame and the links only.
 */
export function ChannelPage({ channel, description, headerActions, manageLabel = "Posts", sections, overviewExtra, overview, children, width = "wide" }: {
  channel: string;
  description: string;
  headerActions?: React.ReactNode;
  manageLabel?: string;
  /** Channel-specific blocks under the tiles (a views chart, top posts). */
  overviewExtra?: React.ReactNode;
  /** The whole Overview tab, for a channel whose Overview is not the frame's tiles (the newsletter's own readers, opens and waiting list). Replaces the tiles and `overviewExtra`. */
  overview?: React.ReactNode;
  /**
   * The channel's own sections, one tab each next to Overview (the URL's `?tab=` holds the key). One strip per page (E7): a channel with
   * several tools lists them here instead of drawing a second strip inside. Default: one "Posts" section labelled `manageLabel`.
   */
  sections?: readonly ChannelSection[];
  /** The channel's tools. A function receives the open section's key. */
  children: React.ReactNode | ((section: string) => React.ReactNode);
  width?: "wide" | "standard";
}) {
  return (
    <PageShell width={width}>
      <ComposeSheetProvider>
        <Suspense fallback={null}>
          <Frame channel={channel} description={description} headerActions={headerActions} sections={sections ?? [{ key: "posts", label: manageLabel }]} overviewExtra={overviewExtra} overview={overview}>{children}</Frame>
        </Suspense>
      </ComposeSheetProvider>
    </PageShell>
  );
}

function Frame({ channel, description, headerActions, sections, overviewExtra, overview, children }: {
  channel: string;
  description: string;
  headerActions?: React.ReactNode;
  sections: readonly ChannelSection[];
  overviewExtra?: React.ReactNode;
  overview?: React.ReactNode;
  children: React.ReactNode | ((section: string) => React.ReactNode);
}) {
  const params = useSearchParams();
  const tab = params?.get("tab");
  // the strip and the content read the same value, so they never disagree: an unknown `?tab=` shows Overview under an Overview tab
  const section = sectionOf(sections, tab ?? null);
  return (
    <>
      <Link href="/dashboard/content" className="text-sm text-muted-foreground hover:underline">← Content</Link>
      <PageHeader
        title={channelName(channel)}
        description={description}
        actions={<>{headerActions}<WindowPicker /></>}
      />
      <TabsStrip pinnedTitle={channelName(channel)} tabs={[{ key: "overview", label: "Overview" }, ...sections]} />
      {section ? (typeof children === "function" ? children(section) : children) : overview ?? <Overview channel={channel} extra={overviewExtra} />}
    </>
  );
}

function Overview({ channel, extra }: { channel: string; extra?: React.ReactNode }) {
  const w = useWindow();
  const key = (CONTENT_CHANNEL_KEYS as readonly string[]).includes(channel) ? (channel as ContentChannelKey) : null;
  const summary = useHomeSummary();
  // read the channel's real health: a channel that is not connected says so instead of "Couldn't read its numbers"
  const health = summary.data?.channels.find((c) => contentChannelKey(c.key) === key)?.health;
  const connected = useMemo(() => (key && health && health !== "disconnected" ? new Set<ContentChannelKey>([key]) : null), [key, health]);
  const row = useContentNumbers(w, connected).find((r) => r.key === key);
  const cw = completeWindow(w); // the span the channel figures cover (complete days), as Content home and Results

  const name = channelName(channel);
  const notConnected = !!key && health === "disconnected";
  // sales and leads credited to this channel's posts, and the stored follower trend (LinkedIn, Facebook)
  const results = useContentResults(w, { enabled: !!key && !notConnected });
  const hasSeries = channel === "linkedin" || channel === "facebook";
  const series = useFollowerSeries(channel, Math.max(30, w.days), hasSeries && !notConnected);
  const sales = results.data?.salesByChannel[channel];
  const followers = hasSeries ? followerTile(series.data, name) : row?.followers != null ? { value: row.followers, change: null } : { na: `Not available yet: ${name} does not share a follower count` };
  return (
    <div className="flex flex-col gap-3.5">
      {COMMENT_CHANNELS.includes(channel) ? (
        <Link href={`${CONTENT_COMMENTS}?channel=${channel}`} className="flex items-center gap-2 rounded-lg border bg-card px-3.5 py-2.5 text-sm hover:bg-muted">
          <ChannelLogo channel={channel} />
          <span className="flex-1">Comments on {name} are answered in one list with every other channel.</span>
          <span className="font-medium">Open Comments</span>
        </Link>
      ) : null}
      <TileGrid>
        {series.isError && hasSeries ? (
          <Tile label="Followers" na={`Couldn't read ${name}'s follower count`} />
        ) : "na" in followers ? (
          // Facebook and Instagram also report a count with their numbers; show that when the stored series has none yet
          row?.followers != null ? <Tile label="Followers" value={figure(row.followers)} /> : <Tile label="Followers" na={followers.na} />
        ) : (
          <Tile label="Followers" value={figure(followers.value)} delta={followers.change === null ? undefined : { value: figure(Math.abs(followers.change)), tone: followers.change > 0 ? "good" : followers.change < 0 ? "bad" : "flat", vs: `in ${w.days} days` }} source="as of the latest daily read" />
        )}
        {key === null ? (
          <Tile label="Views" na={`${name} does not share views`} />
        ) : notConnected ? (
          <Tile label="Views" na={`${name} is not connected`} />
        ) : summary.isError ? (
          <Tile label="Views" na="Couldn't read which channels are connected" />
        ) : summary.isLoading || !row || row.status === "loading" ? (
          <Tile label="Views" value="…" />
        ) : row.status === "ok" && row.views != null ? (
          <Tile label="Views" value={figure(row.views) + (row.cut ? "+" : "")} delta={deltaOf(row.views, row.prevViews, { vs: cw.compareLabel })} source={[row.note, row.prevCut ? "earlier posts not all read" : null, cw.to < w.to ? "up to yesterday" : null].filter(Boolean).join(" · ") || undefined} />
        ) : (
          <Tile label="Views" na={row.reason ?? `${name} does not share views`} />
        )}
        {channel === "beehiiv" && row?.status === "ok" && row.opens != null ? (
          <Tile label="Opens" value={figure(row.opens)} delta={deltaOf(row.opens, row.prevOpens, { vs: cw.compareLabel })} source={["unique opens on issues sent in the window", cw.to < w.to ? "up to yesterday" : null].filter(Boolean).join(" · ")} />
        ) : null}
        {key !== null && !notConnected && results.data?.leads ? (
          <Tile label="Leads" value={figure(results.data.leads.now)} delta={w.compare ? deltaOf(results.data.leads.now, results.data.leads.prev, { vs: w.compareLabel, asPoints: true }) : undefined} source="from forms and buying comments on your posts" />
        ) : (
          <Tile label="Leads" na={results.data ? naFromApi(results.data.leadsReason) : results.isError ? "Couldn't read leads from posts" : key === null || notConnected ? "Not available yet: leads credited to posts" : "…"} />
        )}
        {key === null || notConnected || channel === "beehiiv" ? (
          <Tile label="Sales" na={channel === "beehiiv" ? "Not available yet: newsletter links are not tagged to a post yet" : "Not available yet: sales credited to post links"} />
        ) : results.isError ? (
          <Tile label="Sales" na="Couldn't read sales credited to posts" />
        ) : !results.data ? (
          <Tile label="Sales" value="…" />
        ) : sales ? (
          <Tile label="Sales" value={moneyLabel(sales.money)} source={`${ordersLabel(sales.orders)} · organic only, boosts count in Growth`} />
        ) : results.data.sales === null ? (
          <Tile label="Sales" na="Not available yet: no order has come from a Peakhour post link yet" />
        ) : (
          <Tile label="Sales" value="0" source={`from ${name} post links in this window · organic only`} />
        )}
      </TileGrid>
      {hasSeries && series.data && series.data.points.length >= 3 ? (
        <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="followers-trend">
          <h2 id="followers-trend" className="font-display text-[0.9375rem] font-semibold">Followers</h2>
          <TrendChart pillar="content" label="Followers" ariaLabel={`${name} followers by day, ${figure(series.data.points[series.data.points.length - 1].followers)} at the latest read`} data={series.data.points.map((p) => ({ date: p.date, value: p.followers }))} valueFormatter={figure} />
        </section>
      ) : hasSeries && series.data && !notConnected ? (
        <p className="text-micro text-muted-foreground">The follower line draws once {name} has been read on three different days. {series.data.reason === "no_reads" ? "No day has been read yet." : "Two days so far or fewer."}</p>
      ) : null}
      {extra}
      {BOOSTABLE.includes(channel) ? (
        <section className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3.5" aria-label="Boost a post">
          <p className="min-w-0 flex-1 text-sm">A post that is working can reach more people. Choosing and paying for a boost happens in Growth, where the budget is shown first.</p>
          <Button asChild variant="outline" size="sm"><Link href={GROWTH_HOME}>Boost in Growth</Link></Button>
        </section>
      ) : null}
    </div>
  );
}
