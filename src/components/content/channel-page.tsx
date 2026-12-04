"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { ChannelLogo } from "@/components/console/channel-logo";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { TabsStrip } from "@/components/console/tabs-strip";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { channelName } from "@/lib/channel-catalogue";
import { useContentNumbers } from "@/hooks/use-content-numbers";
import { useHomeSummary } from "@/hooks/use-home-summary";
import { CONTENT_CHANNEL_KEYS, contentChannelKey, figure, type ContentChannelKey } from "@/lib/content-console";
import { CONTENT_COMMENTS } from "@/lib/content-nav";
import { GROWTH_HOME } from "@/lib/growth-v2-nav";

/** Channels a post can be boosted on from Growth. */
const BOOSTABLE: readonly string[] = ["linkedin", "facebook", "instagram", "x", "tiktok"];

export interface ChannelSection {
  key: string;
  label: string;
}

/** The section a `?tab=` value opens, or null when it names none (Overview, or an old link such as `?tab=boost`). */
export function sectionOf(sections: readonly ChannelSection[], tab: string | null): string | null {
  return sections.find((x) => x.key === tab)?.key ?? null;
}

/** Channels whose comments are answered in Content, Comments. */
const COMMENT_CHANNELS: readonly string[] = ["linkedin", "instagram", "facebook", "x"];

/**
 * The channel page frame (template T4, MAP content-channel): back link, the channel's name and logo, the window, an Overview tab and the
 * channel's own tab (its posts and tools). `channel` is a catalogue key; channels without numbers (Threads, WhatsApp) get the frame and the links only.
 */
export function ChannelPage({ channel, description, headerActions, manageLabel = "Posts", sections, overviewExtra, children, width = "wide" }: {
  channel: string;
  description: string;
  headerActions?: React.ReactNode;
  manageLabel?: string;
  /** Channel-specific blocks under the tiles (a views chart, top posts). */
  overviewExtra?: React.ReactNode;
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
      <Suspense fallback={null}>
        <Frame channel={channel} description={description} headerActions={headerActions} sections={sections ?? [{ key: "posts", label: manageLabel }]} overviewExtra={overviewExtra}>{children}</Frame>
      </Suspense>
    </PageShell>
  );
}

function Frame({ channel, description, headerActions, sections, overviewExtra, children }: {
  channel: string;
  description: string;
  headerActions?: React.ReactNode;
  sections: readonly ChannelSection[];
  overviewExtra?: React.ReactNode;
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
      {section ? (typeof children === "function" ? children(section) : children) : <Overview channel={channel} extra={overviewExtra} />}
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
  const name = channelName(channel);
  const notConnected = !!key && health === "disconnected";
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
        {row?.followers != null ? <Tile label="Followers" value={figure(row.followers)} /> : <Tile label="Followers" na={`Not available yet: ${name} does not share a follower count`} />}
        {key === null ? (
          <Tile label="Views" na={`${name} does not share views`} />
        ) : notConnected ? (
          <Tile label="Views" na={`${name} is not connected`} />
        ) : summary.isError ? (
          <Tile label="Views" na="Couldn't read which channels are connected" />
        ) : summary.isLoading || !row || row.status === "loading" ? (
          <Tile label="Views" value="…" />
        ) : row.status === "ok" && row.views != null ? (
          <Tile label="Views" value={figure(row.views)} delta={deltaOf(row.views, row.prevViews, { vs: w.compareLabel })} source={row.note} />
        ) : (
          <Tile label="Views" na={row.reason ?? `${name} does not share views`} />
        )}
        <Tile label="Leads" na="Not available yet: leads credited to posts" />
        <Tile label="Sales" na="Not available yet: sales credited to post links" />
      </TileGrid>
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
