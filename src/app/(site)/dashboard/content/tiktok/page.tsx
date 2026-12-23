"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Clock, Plus } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ChannelLogo } from "@/components/console/channel-logo";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { Button } from "@/components/ui/button";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { useTikTokAvailable, useTikTokItems } from "@/hooks/use-tiktok-content";
import { GAP_NOTE, newPostHref, tiktokFinishHref } from "@/lib/channel-page-view";
import { providerConnection } from "@/lib/channel-connection";
import { CONNECT_A_CHANNEL, CONTENT_HOME } from "@/lib/content-nav";
import { reconnectHref } from "@/lib/integrations-connect";
import { useContentHubIntegrations } from "@/hooks/use-content-hub-integrations";
import type { ScheduledItemDto } from "@/lib/scheduler/types";
import { TIKTOK_PATH, TIKTOK_PROVIDER, isSupersededCopy, isVideoItem, tiktokStatusView, type TikTokStatusView } from "@/lib/tiktok-content-view";

import { formatInBusinessZone } from "@/lib/zoned-format";
const TONE: Record<TikTokStatusView["tone"], StatusTone> = { neutral: "med", info: "info", success: "ok", warning: "gold", destructive: "crit" };

/**
 * TikTok (Content > Channels): the same page as the other channels, without the parts TikTok gives us nothing for. TikTok shares no numbers with Peakhour
 * yet (video.list is not asked for and no reader is built), so there are no tiles and no chart, and the page says why in one line. It lists the posts
 * Peakhour holds, with their real state.
 *
 * ★WRITING AND FINISHING A POST ARE IN CREATE. "New post" opens Create on TikTok; "Finish" on a row and the waiting line open Create at the post's choices (who can see it,
 * comments, Duet, Stitch, the promo label), which TikTok requires each time. An old `?post=<id>` link to a post that has choices to make is sent on to Create.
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
  const hub = useContentHubIntegrations();
  // The shared connection rule (`lib/channel-connection.ts`), the same one every channel page reads.
  const state = hub.data ? providerConnection(hub.data, TIKTOK_PROVIDER) : null;
  const health = state === null ? null : state === "not_connected" ? "none" : state === "needs_reconnect" ? "broken" : "ok";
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
              <Link href={newPostHref("tiktok")} title="Opens Create">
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
  // A row a reschedule replaced is a copy, not a post: only the live row shows.
  const list = (items.data?.items ?? []).filter((i) => !isSupersededCopy(i));
  const waiting = list.filter((i) => tiktokStatusView(i).action !== null);
  // An old `?post=<id>` link (Needs your OK, a bookmark) to a post that has choices to make goes on to Create, where they are made; a post that is only waiting is scrolled to and outlined here.
  const target = wanted && items.data ? items.data.items.find((i) => i._id === wanted) : undefined;
  const toCreate = target && tiktokStatusView(target).action !== null ? tiktokFinishHref(target._id) : null;
  useEffect(() => {
    if (toCreate) router.replace(toCreate);
  }, [toCreate, router]);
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
          <Link href={tiktokFinishHref(waiting[0]!._id)} className="inline-flex items-center gap-2 text-foreground no-underline hover:underline">
            <span aria-hidden className="size-1.5 rounded-full bg-brand" />
            {waiting.length === 1 ? "1 post is waiting for your choices" : `${waiting.length} posts are waiting for your choices`} ›
          </Link>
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
              {list.map((item) => <Row key={item._id} item={item} highlighted={item._id === wanted} />)}
            </ul>
          )}
        </section>
        <section className="flex flex-col gap-1 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="tt-works">
          <h2 id="tt-works" className="font-display text-[0.9375rem] font-semibold">What works here</h2>
          <p className="text-sm text-muted-foreground">Peakhour learns what works here once TikTok shares numbers.</p>
        </section>
      </div>
    </>
  );
}

function Row({ item, highlighted }: { item: ScheduledItemDto; highlighted: boolean }) {
  const view = tiktokStatusView(item);
  const made = new Date(item.createdAt);
  const day = Number.isNaN(made.getTime()) ? "" : formatInBusinessZone(made, "en-GB", { day: "numeric", month: "short" });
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
        <Button asChild size="sm">
          <Link href={tiktokFinishHref(item._id)}>Finish</Link>
        </Button>
      ) : null}
    </li>
  );
}
