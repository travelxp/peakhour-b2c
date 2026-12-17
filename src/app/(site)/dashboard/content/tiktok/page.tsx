"use client";

import { Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock, Plus } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ChannelLogo } from "@/components/console/channel-logo";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { Button } from "@/components/ui/button";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { useTikTokAvailable, useTikTokItems } from "@/hooks/use-tiktok-content";
import { GAP_NOTE, newPostHref } from "@/lib/channel-page-view";
import { channelHealth } from "@/lib/channels-nav";
import { CONNECT_A_CHANNEL, CONTENT_HOME } from "@/lib/content-nav";
import { reconnectHref } from "@/lib/integrations-connect";
import { contentHubIntegrationsQuery } from "@/lib/nav-queries";
import type { ScheduledItemDto } from "@/lib/scheduler/types";
import { TIKTOK_PATH, TIKTOK_PROVIDER, isSupersededCopy, isVideoItem, tiktokStatusView, type TikTokStatusView } from "@/lib/tiktok-content-view";

// The sheet stays here until Create reads `?channel=tiktok&item=<id>` (follow-up): links to `?post=<id>` (Needs your OK) and the waiting line open it.
const TikTokPostSheet = dynamic(() => import("@/components/tiktok/tiktok-post-sheet").then((m) => m.TikTokPostSheet), { ssr: false });

const TONE: Record<TikTokStatusView["tone"], StatusTone> = { neutral: "med", info: "info", success: "ok", warning: "gold", destructive: "crit" };

/**
 * TikTok (Content > Channels): the same page as the other channels, without the parts TikTok gives us nothing for. TikTok shares no numbers with Peakhour
 * yet (video.list is not asked for and no reader is built), so there are no tiles and no chart, and the page says why in one line. It lists the posts
 * Peakhour holds, with their real state.
 *
 * ★WRITING MOVED TO CREATE; FINISHING A SAVED POST STAYS HERE FOR NOW. "New post" opens Create with TikTok ticked. TikTok's required choices (who can see it,
 * comments, Duet, Stitch, the promo label) are still made in the post sheet, opened by `?post=<id>` (the links in Needs your OK) and by "Finish" on a row, until
 * Create reads `?channel=tiktok&item=<id>` (follow-up) and the sheet moves into its TikTok step.
 */
export default function TikTokPage() {
  return (
    <PageShell width="wide">
      <Suspense fallback={null}>
        <OAuthConnectResult />
      </Suspense>
      <Suspense fallback={<LoadingState shape="tiles" label="Loading TikTok" />}>
        <Body />
      </Suspense>
    </PageShell>
  );
}

function Body() {
  const avail = useTikTokAvailable();
  const hub = useQuery(contentHubIntegrationsQuery);
  const health = hub.data ? channelHealth(hub.data.integrations, TIKTOK_PROVIDER) : null;
  return (
    <>
      <Link href={CONTENT_HOME} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Content
      </Link>
      <PageHeader
        title="TikTok"
        description="Your own posts."
        icon={<ChannelLogo channel="tiktok" size={28} />}
        actions={
          avail.available ? (
            <Button asChild size="sm" className="gap-1.5">
              <Link href={newPostHref("tiktok")} title="Opens Create with TikTok ticked">
                <Plus className="size-3.5" aria-hidden /> New post
              </Link>
            </Button>
          ) : null
        }
      />
      {avail.loading ? (
        <LoadingState shape="list" label="Loading TikTok" />
      ) : avail.error ? (
        <ErrorState what="TikTok" reason="Peakhour could not check it just now. Nothing has changed." onRetry={avail.refetch} />
      ) : !avail.available ? (
        <EmptyState title="TikTok is coming soon" text="You will be able to prepare and post to TikTok from here once it opens for your account." action={<Clock aria-hidden className="size-4" />} />
      ) : health === "none" ? (
        <EmptyState title="TikTok is not connected" text="Connect TikTok to prepare videos and photo posts." action={<Button asChild size="sm"><Link href={CONNECT_A_CHANNEL}>Connect TikTok</Link></Button>} />
      ) : (
        <Ready broken={health === "broken"} />
      )}
      <details className="rounded-lg border bg-card">
        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">TikTok settings</summary>
        <div className="flex flex-col divide-y border-t text-sm">
          <div className="px-4 py-3">
            <b className="block font-medium">How posting works</b>
            <span className="block text-xs text-muted-foreground">You write and approve a post in Create, then choose who can see it each time. TikTok requires this.</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <b className="block font-medium">Connection</b>
              <span className="block text-xs text-muted-foreground">Reconnect, switch the account or disconnect TikTok in Connected accounts.</span>
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href={CONNECT_A_CHANNEL}>Manage connection</Link>
            </Button>
          </div>
        </div>
      </details>
    </>
  );
}

function Ready({ broken }: { broken: boolean }) {
  const params = useSearchParams();
  const wanted = params?.get("post") ?? null;
  const router = useRouter();
  const items = useTikTokItems(true);
  const [posting, setPosting] = useState<ScheduledItemDto | null>(null);
  const [handled, setHandled] = useState<string | null>(null);
  // A row a reschedule replaced is a copy, not a post: only the live row shows.
  const list = (items.data?.items ?? []).filter((i) => !isSupersededCopy(i));
  const waiting = list.filter((i) => tiktokStatusView(i).action !== null);
  // `?post=<id>` is followed each time it changes: an item with something to do opens its sheet, one that is only waiting is scrolled to and outlined.
  if (wanted !== handled) {
    if (wanted === null) setHandled(null);
    else if (items.data) {
      setHandled(wanted);
      const target = items.data.items.find((i) => i._id === wanted);
      if (target && tiktokStatusView(target).action !== null) setPosting(target);
    }
  }
  useEffect(() => {
    if (wanted) document.getElementById(`tiktok-item-${wanted}`)?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [wanted, items.data]);
  return (
    <>
      {broken ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          <span className="min-w-0 flex-1"><strong className="font-semibold">TikTok needs you to log in again.</strong> Until you do, nothing can be posted.</span>
          <Button asChild size="sm" variant="outline"><Link href={reconnectHref(TIKTOK_PATH, TIKTOK_PROVIDER)}>Reconnect TikTok</Link></Button>
        </div>
      ) : null}
      {waiting.length > 0 ? (
        <nav aria-label="TikTok: what is next" className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border bg-card px-3 py-2 text-sm">
          <button type="button" onClick={() => setPosting(waiting[0]!)} className="inline-flex items-center gap-2 text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring">
            <span aria-hidden className="size-1.5 rounded-full bg-brand" />
            {waiting.length === 1 ? "1 post is waiting for your choices" : `${waiting.length} posts are waiting for your choices`}
            <span aria-hidden> ›</span>
          </button>
        </nav>
      ) : null}
      <div role="status" className="rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">{GAP_NOTE.tiktok}</div>
      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="flex flex-col gap-2 rounded-lg border bg-card" aria-labelledby="tt-posts">
          <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
            <h2 id="tt-posts" className="font-display text-[0.9375rem] font-semibold">Posts</h2>
            <span className="text-micro text-muted-foreground">newest first</span>
          </div>
          {items.isError ? (
            <div className="px-4 pb-4"><ErrorState what="your TikTok posts" onRetry={() => void items.refetch()} /></div>
          ) : items.isLoading ? (
            <div className="px-4 pb-4"><LoadingState shape="list" label="Loading TikTok posts" /></div>
          ) : list.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No TikTok posts yet. Write a caption in Create, add a video or photos and approve it. It will show here.</p>
          ) : (
            <ul className="divide-y border-t" aria-label="TikTok posts">
              {list.map((item) => <Row key={item._id} item={item} highlighted={item._id === wanted} onFinish={() => setPosting(item)} />)}
            </ul>
          )}
        </section>
        <section className="flex flex-col gap-1 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="tt-works">
          <h2 id="tt-works" className="font-display text-[0.9375rem] font-semibold">What works here</h2>
          <p className="text-sm text-muted-foreground">Peakhour learns what works here once TikTok shares numbers.</p>
        </section>
      </div>
      <TikTokPostSheet
        item={posting}
        onOpenChange={(o) => !o && setPosting(null)}
        onNewPost={() => {
          setPosting(null);
          router.push(newPostHref("tiktok"));
        }}
      />
    </>
  );
}

function Row({ item, highlighted, onFinish }: { item: ScheduledItemDto; highlighted: boolean; onFinish: () => void }) {
  const view = tiktokStatusView(item);
  const made = new Date(item.createdAt);
  const day = Number.isNaN(made.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(made);
  return (
    <li id={`tiktok-item-${item._id}`} className={`flex flex-wrap items-start gap-3 px-4 py-2.5 ${highlighted ? "bg-muted/50" : ""}`} data-highlighted={highlighted ? "true" : undefined}>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="line-clamp-2 text-sm font-medium">{item.payload.text || "TikTok post with no caption"}</span>
          <StatusPill tone={TONE[view.tone]}>{view.label}</StatusPill>
        </span>
        <span className="block text-xs text-muted-foreground">{[day, isVideoItem(item) ? "video" : "photos"].filter(Boolean).join(" · ")}</span>
        <span className="block text-xs text-muted-foreground">{view.detail}</span>
      </span>
      {view.action !== null ? (
        <Button size="sm" onClick={onFinish}>Finish</Button>
      ) : null}
    </li>
  );
}
