"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { ChannelLogo, Tile, TileGrid, TabsStrip, WindowPicker, channelName, deltaOf, useWindow } from "@/components/console";
import { useContentNumbers } from "@/hooks/use-content-numbers";
import { CONTENT_CHANNEL_KEYS, figure, type ContentChannelKey } from "@/lib/content-console";
import { CONTENT_COMMENTS } from "@/lib/content-nav";
import { GROWTH_HOME } from "@/lib/growth-v2-nav";

/** Channels a post can be boosted on from Growth. */
const BOOSTABLE: readonly string[] = ["linkedin", "facebook", "instagram", "x", "tiktok"];

/**
 * The channel page frame (template T4, MAP content-channel): back link, the channel's name and logo, the window, an Overview tab and the
 * channel's own tab (its posts and tools). `channel` is a catalogue key; channels without numbers (Threads, WhatsApp) get the frame and the links only.
 */
export function ChannelPage({ channel, description, headerActions, manageLabel = "Posts", overviewExtra, children, width = "wide" }: {
  channel: string;
  description: string;
  headerActions?: React.ReactNode;
  manageLabel?: string;
  /** Channel-specific blocks under the tiles (a views chart, top posts). */
  overviewExtra?: React.ReactNode;
  /** The channel's tools: the "Posts" tab. */
  children: React.ReactNode;
  width?: "wide" | "standard";
}) {
  return (
    <PageShell width={width}>
      <Suspense fallback={null}>
        <Frame channel={channel} description={description} headerActions={headerActions} manageLabel={manageLabel} overviewExtra={overviewExtra}>{children}</Frame>
      </Suspense>
    </PageShell>
  );
}

function Frame({ channel, description, headerActions, manageLabel, overviewExtra, children }: {
  channel: string;
  description: string;
  headerActions?: React.ReactNode;
  manageLabel: string;
  overviewExtra?: React.ReactNode;
  children: React.ReactNode;
}) {
  const params = useSearchParams();
  const tab = params?.get("tab");
  // any other `?tab=` (the LinkedIn Boost button sends `boost`, the X page its own tabs) belongs to the channel's own tab
  const onPosts = !!tab && tab !== "overview";
  return (
    <>
      <Link href="/dashboard/content" className="text-sm text-muted-foreground hover:underline">← Content</Link>
      <PageHeader
        title={channelName(channel)}
        description={description}
        actions={<>{headerActions}<WindowPicker /></>}
      />
      <TabsStrip pinnedTitle={channelName(channel)} tabs={[{ key: "overview", label: "Overview" }, { key: "posts", label: manageLabel }]} />
      {onPosts ? children : <Overview channel={channel} extra={overviewExtra} />}
    </>
  );
}

function Overview({ channel, extra }: { channel: string; extra?: React.ReactNode }) {
  const w = useWindow();
  const key = (CONTENT_CHANNEL_KEYS as readonly string[]).includes(channel) ? (channel as ContentChannelKey) : null;
  const connected = useMemo(() => (key ? new Set<ContentChannelKey>([key]) : null), [key]);
  const row = useContentNumbers(w, connected).find((r) => r.key === key);
  const name = channelName(channel);
  return (
    <div className="flex flex-col gap-3.5">
      <Link href={`${CONTENT_COMMENTS}?channel=${channel}`} className="flex items-center gap-2 rounded-lg border bg-card px-3.5 py-2.5 text-sm hover:bg-muted">
        <ChannelLogo channel={channel} />
        <span className="flex-1">Comments on {name} are answered in one list with every other channel.</span>
        <span className="font-medium">Open Comments</span>
      </Link>
      <TileGrid>
        {row?.followers != null ? <Tile label="Followers" value={figure(row.followers)} /> : <Tile label="Followers" na={`Not available yet: ${name} does not share a follower count`} />}
        {!row || row.status === "loading" ? (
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
