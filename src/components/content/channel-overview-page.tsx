"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Plus } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ChannelLogo } from "@/components/console/channel-logo";
import { Tile, TileGrid } from "@/components/console/tile";
import { TrendChart } from "@/components/console/trend-chart";
import { StatusPill } from "@/components/console/status-pill";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { Button } from "@/components/ui/button";
import { channelPageApi, type ChannelPageData, type ChannelPageKey, type ChannelPost } from "@/lib/api/channel-page";
import { CONNECTION_WORDS, providerConnection } from "@/lib/channel-connection";
import {
  CHANNEL_VIEWS,
  COL_HEADER,
  GAP_NOTE,
  boostHref,
  buildTiles,
  cellOf,
  chartLabel,
  columnsFor,
  commentsHref,
  newPostHref,
  orderPosts,
  outsideFailure,
  pillOf,
  postMeta,
  postsFootnote,
  reuseHref,
  weeklyPoints,
  whenLabel,
  workPill,
  type PostOrder,
} from "@/lib/channel-page-view";
import { CHANNEL_PAGES, CONNECT_A_CHANNEL, CONTENT_CALENDAR, CONTENT_HOME } from "@/lib/content-nav";
import { figure } from "@/lib/content-console";
import { reconnectHref } from "@/lib/integrations-connect";
import { useContentHubIntegrations } from "@/hooks/use-content-hub-integrations";
import { deskKeys } from "@/hooks/use-desk-settings";
import { api } from "@/lib/api";
import { teamZoneFrom } from "@/lib/team-time-zone";
import type { TeamZoneResponse } from "@/lib/inbox-desk";
import { flattenMetaIntegration } from "@/lib/integrations-meta";
import { formatSyncedInZone, metricsWords } from "@/lib/integrations-row";
import { useAuth } from "@/providers/auth-provider";

/** Posts shown before "Show all". */
const FIRST_PAGE = 10;

/**
 * A channel page (Content > Channels): ONE layout for LinkedIn, Instagram, Facebook, Threads and X, in this order: back link, header (logo, time window,
 * New post), one waiting line, a gap note where the platform gives no numbers, the tiles, views by week, the Posts table, "What works here", then the
 * channel's settings in a closed block. No tabs, no comments banner, no "Connected" badge (a connection says something only when it is broken).
 *
 * ONE request: `GET /v1/content/channel-page` answers the tiles, the chart, the posts with their tags and "what works"; the shared connections read (the
 * sidebar's, already cached) says whether the connection is broken. What differs per channel is data in `channel-page-view.ts`, not code here.
 * `extra` is a block under the rail (Facebook's "Ads from this Page"); `settings` fills the closed block (the connection row is always there).
 */
export function ChannelOverviewPage({ channel, extra, settings }: { channel: ChannelPageKey; extra?: React.ReactNode; settings?: React.ReactNode }) {
  return (
    <PageShell width="wide">
      <Suspense fallback={<LoadingState shape="tiles" label={`Loading ${CHANNEL_VIEWS[channel].name}`} />}>
        <Body channel={channel} extra={extra} settings={settings} />
      </Suspense>
    </PageShell>
  );
}

function Body({ channel, extra, settings }: { channel: ChannelPageKey; extra?: React.ReactNode; settings?: React.ReactNode }) {
  const view = CHANNEL_VIEWS[channel];
  const w = useWindow();
  const { business } = useAuth();
  const read = useQuery({
    queryKey: ["channel-page", business?._id ?? null, channel, w.from, w.to, w.prevFrom, w.prevTo],
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
    queryFn: () => channelPageApi.read({ channel, from: w.from, to: w.to, prevFrom: w.prevFrom, prevTo: w.prevTo }),
  });
  const hub = useContentHubIntegrations();
  const provider = CHANNEL_PAGES.find((c) => c.key === channel)!.provider;
  // The shared connection rule (`lib/channel-connection.ts`): the same words and states as Create and Connected accounts.
  const conn = hub.data ? providerConnection(hub.data, provider) : null;
  const data = read.data;
  // ★A3-18: the schedule can report success while THIS business's numbers did not update; the api keeps a record per business and channel, shown as text beside the figures, in the business's zone.
  // ★ONLY ONCE THE BUSINESS'S ZONE HAS BEEN READ: `useBusinessZone` falls back to India time while loading or on a failed read, and a day printed in the wrong zone is worse than no day. (TZONE b2c#1113 adds `useBusinessZoneState`: switch to it and drop this query.)
  const zoneRead = useQuery({ queryKey: deskKeys.zone(business?._id ?? "none"), queryFn: () => api.get<TeamZoneResponse>("/v1/inbox-desk/team-zone"), enabled: Boolean(business?._id), staleTime: 30_000 });
  const zone = zoneRead.data ? teamZoneFrom(zoneRead.data.hoursTimeZone, zoneRead.data.businessTimeZone) : null;
  const syncRow = hub.data ? flattenMetaIntegration(Array.isArray(hub.data.integrations) ? hub.data.integrations : []).find((r) => r.provider === provider) : undefined;
  // not while the reconnect banner already says the login needs renewing
  const stale = conn === "not_connected" || conn === "needs_reconnect" || !zone ? null : metricsWords(syncRow?.syncState, channel, view.name, (iso) => formatSyncedInZone(iso, zone));

  return (
    <>
      <Link href={CONTENT_HOME} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Content
      </Link>
      <PageHeader
        title={view.name}
        description={view.description}
        icon={<ChannelLogo channel={channel} size={28} />}
        actions={
          <>
            {/* Always: the posts are windowed on every channel, including those with no numbers, and the header must not shift when the read lands. */}
            <WindowPicker />
            <Button asChild size="sm" className="gap-1.5">
              <Link href={newPostHref(channel)} title="Opens Create">
                <Plus className="size-3.5" aria-hidden /> New post
              </Link>
            </Button>
          </>
        }
      />
      {conn === "not_connected" ? (
        <EmptyState
          title={`${view.name} is not connected`}
          text={`Connect ${view.name} to see its numbers and posts here.`}
          action={
            <Button asChild size="sm">
              <Link href={CONNECT_A_CHANNEL}>Connect {view.name}</Link>
            </Button>
          }
        />
      ) : (
        <>
          {conn === "needs_reconnect" ? <ReconnectBanner name={view.name} href={reconnectHref(`/dashboard/content/${channel}`, provider)} /> : null}
          {conn === "needs_page" || conn === "needs_instagram" || conn === "needs_login_choice" ? <SetupBanner name={view.name} words={CONNECTION_WORDS[conn]} /> : null}
          {/* the login has no Pages permission: the fix is a fresh Meta sign-in that asks for Pages, started from Connected accounts (that row has a Connect button) and returning here */}
          {conn === "needs_pages_login" ? <SetupBanner name={view.name} words={CONNECTION_WORDS[conn]} href={reconnectHref(`/dashboard/content/${channel}`, provider)} cta={CONNECTION_WORDS.needs_pages_login} /> : null}
          {stale ? <p role="status" className="text-sm text-muted-foreground">{stale}</p> : null}
          {read.isError ? (
            <ErrorState what={`${view.name} numbers`} reason="Peakhour could not read them just now. Nothing has changed." onRetry={() => void read.refetch()} />
          ) : !data ? (
            <LoadingState shape="tiles" label={`Loading ${view.name}`} />
          ) : (
            <Loaded channel={channel} data={data} />
          )}
        </>
      )}
      {extra}
      <Settings name={view.name}>
        {settings}
      </Settings>
    </>
  );
}

/** The login works but posts cannot go out yet (a Page to choose, an Instagram account to link): the same words as Connected accounts, and the one place that fixes it. */
function SetupBanner({ name, words, href = CONNECT_A_CHANNEL, cta = "Open Connected accounts" }: { name: string; words: string; href?: string; cta?: string }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
      <span className="min-w-0 flex-1">
        <strong className="font-semibold">{words}.</strong> Until then, {name} posts cannot be sent from Peakhour.
      </span>
      <Button asChild size="sm" variant="outline">
        <Link href={href}>{cta}</Link>
      </Button>
    </div>
  );
}

function ReconnectBanner({ name, href }: { name: string; href: string }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
      <span className="min-w-0 flex-1">
        <strong className="font-semibold">{name} needs you to log in again.</strong> Until you do, new numbers and posts are not read.
      </span>
      <Button asChild size="sm" variant="outline">
        <Link href={href}>Reconnect {name}</Link>
      </Button>
    </div>
  );
}

function Loaded({ channel, data }: { channel: ChannelPageKey; data: ChannelPageData }) {
  const view = CHANNEL_VIEWS[channel];
  const w = useWindow();
  const tiles = data.numbers ? buildTiles(view, data, w) : [];
  const points = weeklyPoints(data);
  return (
    <>
      <WaitingLine view={view} data={data} />
      {!data.numbers && GAP_NOTE[channel] ? (
        <div role="status" className="rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">
          {GAP_NOTE[channel]}
        </div>
      ) : null}
      {tiles.length > 0 ? (
        <TileGrid>
          {tiles.map((t) => (
            <Tile key={t.key} label={t.label} value={t.value} delta={t.delta} source={t.source} na={t.na} />
          ))}
        </TileGrid>
      ) : null}
      {data.numbers && view.note ? <p className="text-sm text-muted-foreground">{view.note}</p> : null}
      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-3.5">
          {data.numbers && points.length > 0 ? (
            <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="ch-views">
              <div className="flex items-baseline justify-between gap-2">
                <h2 id="ch-views" className="font-display text-[0.9375rem] font-semibold">Views by week</h2>
                {w.compare ? <span className="text-micro text-muted-foreground">dashed: the {w.days} days before</span> : null}
              </div>
              <TrendChart pillar="content" label="Views" priorLabel={`The ${w.days} days before`} ariaLabel={chartLabel(view.name, points)} data={points} valueFormatter={figure} />
              <p className="text-micro text-muted-foreground">Each week adds up the views of the posts published that week.</p>
            </section>
          ) : null}
          <PostsCard channel={channel} data={data} />
        </div>
        <div className="flex min-w-0 flex-col gap-3.5">
          <WorksCard data={data} gap={!data.numbers} />
        </div>
      </div>
    </>
  );
}

/** The one waiting line: comments on this channel (a link to its filter in Comments, no count the api cannot give) and the next post that goes out. */
function WaitingLine({ view, data }: { view: (typeof CHANNEL_VIEWS)[ChannelPageKey]; data: ChannelPageData }) {
  if (!view.commentsFilter && !data.nextScheduled) return null;
  const link = "inline-flex items-center gap-2 text-foreground no-underline hover:underline";
  return (
    <nav aria-label={`${view.name}: what is next`} className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border bg-card px-3 py-2 text-sm">
      {view.commentsFilter ? (
        <Link href={commentsHref(view.commentsFilter)} className={link}>
          <span aria-hidden className="size-1.5 rounded-full bg-state-info" />
          Comments on {view.name} ›
        </Link>
      ) : null}
      {data.nextScheduled ? (
        <Link href={CONTENT_CALENDAR} className={link}>
          <span aria-hidden className="size-1.5 rounded-full bg-brand" />
          Next post goes out {whenLabel(data.nextScheduled.at)} ›
        </Link>
      ) : null}
    </nav>
  );
}

const SEG = "inline-flex overflow-hidden rounded-lg border bg-card text-sm";
const SEG_BTN = "whitespace-nowrap border-r px-2.5 py-1 last:border-r-0 focus-visible:outline-2 focus-visible:outline-ring";

function PostsCard({ channel, data }: { channel: ChannelPageKey; data: ChannelPageData }) {
  const view = CHANNEL_VIEWS[channel];
  const failure = outsideFailure(view.name, data.outside);
  const w = useWindow();
  const [order, setOrder] = useState<PostOrder>(data.numbers ? "best" : "newest");
  const [all, setAll] = useState(false);
  const cols = columnsFor(view, data);
  const rows = orderPosts(data.posts, data.numbers ? order : "newest");
  const shown = all ? rows : rows.slice(0, FIRST_PAGE);
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card" aria-labelledby="ch-posts">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5">
        <h2 id="ch-posts" className="font-display text-[0.9375rem] font-semibold">Posts</h2>
        {data.numbers ? (
          <div role="group" aria-label="Order" className={SEG}>
            {(["best", "newest"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={order === k} className={`${SEG_BTN} ${order === k ? "bg-primary text-primary-foreground" : ""}`} onClick={() => setOrder(k)}>
                {k === "best" ? "Best first" : "Newest"}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-micro text-muted-foreground">newest first</span>
        )}
      </div>
      {failure ? (
        <p role="alert" className="mx-4 rounded-lg border border-warning bg-warning/10 px-3 py-2 text-sm" data-testid="outside-failure">
          <strong className="font-semibold">{failure.title}</strong> {failure.why}
        </p>
      ) : null}
      {rows.length === 0 ? (failure ? null : (
        <p className="px-4 pb-4 text-sm text-muted-foreground">
          {channel === "linkedin" || data.outside?.state === "ok" ? `No ${view.name} posts were published in this window.` : "No posts made with Peakhour were published in this window."}
        </p>
      )) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] border-collapse text-sm">
            <caption className="sr-only">{view.name} posts published in the window, with their numbers</caption>
            <thead>
              <tr className="border-y bg-muted/40 text-left text-micro text-muted-foreground">
                <th scope="col" className="px-4 py-1.5 font-medium">Post</th>
                {cols.map((c) => (
                  <th key={c} scope="col" className="px-2 py-1.5 text-right font-medium">{COL_HEADER[c]}</th>
                ))}
                <th scope="col" className="px-4 py-1.5 text-right font-medium"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <PostRow key={p.id} channel={channel} post={p} cols={cols} days={w.days} numbers={data.numbers} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-3 text-xs text-muted-foreground">
        <span>
          {shown.length} of {data.totalPosts} {data.totalPosts === 1 ? "post" : "posts"}
          {data.totalPosts > data.posts.length ? ` (the newest ${data.posts.length} are loaded)` : ""}
        </span>
        {data.mayBeCut ? <span>More posts were published in this window than can be read at once.</span> : null}
        {data.boostFailed ? <span role="status">Boost suggestions could not be read just now.</span> : null}
        <span className="flex-1" />
        {rows.length > FIRST_PAGE ? (
          <Button type="button" size="sm" variant="outline" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? "Show fewer" : "Show all"}
          </Button>
        ) : null}
      </div>
      <p className="px-4 pb-3.5 text-xs text-muted-foreground">
        {postsFootnote(channel, view.name, data.outside, data.posts.some((p) => p.origin === "native"))}
      </p>
    </section>
  );
}

function PostRow({ channel, post, cols, days, numbers }: { channel: ChannelPageKey; post: ChannelPost; cols: ReturnType<typeof columnsFor>; days: number; numbers: boolean }) {
  const view = CHANNEL_VIEWS[channel];
  const pill = pillOf(post.tag, days);
  return (
    <tr className="border-b align-top last:border-b-0">
      <td className="max-w-[22rem] px-4 py-2.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="line-clamp-2 font-medium">{post.title}</span>
          {pill ? <StatusPill tone={pill.tone}>{pill.text}</StatusPill> : null}
        </span>
        <span className="block text-xs text-muted-foreground">{postMeta(post, view.name)}</span>
        {post.boostWhy ? <span className="block text-xs text-brand-ink">{post.boostWhy}</span> : null}
        {post.figuresNote === "not_read_on_x" ? <span className="block text-xs text-muted-foreground">Views aren&apos;t read for posts made on X</span> : post.figuresNote === "views_after_2_days" ? <span className="block text-xs text-muted-foreground">Views are read 2 days after posting</span> : !numbers ? <span className="block text-xs text-muted-foreground">Not shared yet</span> : !post.measured ? <span className="block text-xs text-muted-foreground">Numbers not read yet</span> : null}
      </td>
      {cols.map((c) => {
        const cell = cellOf(c, post);
        return (
          <td key={c} className={`px-2 py-2.5 text-right tabular-nums ${cell.quiet ? "text-muted-foreground" : ""}`}>
            {cell.quiet ? (
              <>
                <span aria-hidden>{cell.text}</span>
                <span className="sr-only">not read</span>
              </>
            ) : (
              cell.text
            )}
          </td>
        );
      })}
      <td className="whitespace-nowrap px-4 py-2.5 text-right">
        <span className="inline-flex gap-1.5">
          {post.tag === "boost" && view.boostable ? (
            <Button asChild size="sm" variant="outline">
              <Link href={boostHref(channel, post)}>
                Boost<span className="sr-only">: {post.title}</span>
              </Link>
            </Button>
          ) : null}
          <Button asChild size="sm" variant="ghost">
            <Link href={reuseHref(channel, post, view.name)}>
              Reuse<span className="sr-only">: {post.title}</span>
            </Link>
          </Button>
        </span>
      </td>
    </tr>
  );
}

function WorksCard({ data, gap }: { data: ChannelPageData; gap: boolean }) {
  return (
    <section className="flex flex-col gap-1 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="ch-works">
      <h2 id="ch-works" className="font-display text-[0.9375rem] font-semibold">What works here</h2>
      {data.whatWorks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {gap ? "Peakhour learns what works here once this channel shares numbers." : "Peakhour says what works once at least 5 of your posts here have numbers."}
        </p>
      ) : (
        <ul className="divide-y">
          {data.whatWorks.map((r, i) => {
            const pill = workPill(r.kind);
            return (
              <li key={`${r.kind}-${i}`} className="flex items-start gap-2.5 py-2 text-sm">
                <StatusPill tone={pill.tone} className="mt-0.5 min-w-[4.75rem] justify-center">{pill.text}</StatusPill>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{r.text}</span>
                  {r.detail ? <span className="block text-xs text-muted-foreground">{r.detail}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Settings({ name, children }: { name: string; children?: React.ReactNode }) {
  return (
    <details className="group rounded-lg border bg-card">
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        {name} settings
      </summary>
      <div className="flex flex-col divide-y border-t">
        {children}
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">
            <b className="block font-medium">Connection</b>
            <span className="block text-xs text-muted-foreground">Reconnect, switch the account or disconnect {name} in Connected accounts.</span>
          </span>
          <Button asChild size="sm" variant="outline">
            <Link href="/dashboard/integrations">Manage connection</Link>
          </Button>
        </div>
      </div>
    </details>
  );
}
