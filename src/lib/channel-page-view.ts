import type { TileDelta } from "@/components/console/tile";
import { deltaOf } from "@/components/console/tile";
import type { ConsoleWindow } from "@/components/console/window";
import type { ChannelPageData, ChannelPageKey, ChannelPost, PostFigures, PostTag, WorkRow } from "@/lib/api/channel-page";
import { boostInGrowthHref, META_POST_ID } from "@/lib/boost-link";
import { CONTENT_COMMENTS, CONTENT_CREATE } from "@/lib/content-nav";
import { figure } from "@/lib/content-console";
import { moneyLabel, ordersLabel, salesComparable } from "@/lib/content-results-view";
import { GROWTH_HOME } from "@/lib/growth-v2-nav";

import { formatInBusinessZone } from "@/lib/zoned-format";
/**
 * The per-channel parts of a channel page (Content > Channels): what each page counts, which columns its posts table has and which words it
 * uses. The page component is ONE (ChannelOverviewPage); everything that differs between LinkedIn, Instagram, Facebook, Threads, X and
 * TikTok is in this file, as data, so a number is added or left out in one place. Pure: no React, so it is unit tested.
 *
 * ★NEVER SHOW A NUMBER WE DO NOT READ. A tile or a column exists only where the api reads the figure for that channel (api
 * `channel-page-read.ts`; the readers are LinkedIn `linkedin-post-sync`, X `x-metrics-sync`, Facebook and Instagram `meta-post-metrics-sync`):
 *   LinkedIn   views, reactions (likes, comments, shares); followers; sales. No clicks (LinkedIn's sync does not store them).
 *   Instagram  views, reach, saves, likes and comments. No followers series, no clicks (a caption holds no link).
 *   Facebook   views, reach, clicks (every click on a post), reactions; followers; sales.
 *   X          views, likes, replies, reposts and quotes; sales. No followers.
 *   Threads    nothing yet (threads_manage_insights is not asked for at connect): the page says why and lists the posts "Not shared yet".
 *   TikTok     nothing yet (video.list is not asked for); the page lists the posts Peakhour holds, with no read from this api.
 */

export type TileKey = "followers" | "views" | "reach" | "saves" | "clicks" | "reactions" | "likesComments" | "sales";
export type ColKey = "views" | "reach" | "saves" | "clicks" | "reactions" | "likesComments" | "likes" | "replies" | "reposts" | "sales";

export interface ChannelView {
  key: ChannelPageKey;
  name: string;
  /** The line under the title. */
  description: string;
  tiles: TileKey[];
  cols: ColKey[];
  /** One line under the tiles saying what is not here and why. */
  note?: string;
  /** Comments on this channel are answered in Content > Comments, under this filter. Absent: no comments queue for the channel. */
  commentsFilter?: string;
  /** The channel's posts can be boosted from Growth (it has an ads platform). */
  boostable: boolean;
}

export const CHANNEL_VIEWS: Record<ChannelPageKey, ChannelView> = {
  linkedin: {
    key: "linkedin",
    name: "LinkedIn",
    description: "Your own posts. Boosts and ads are in Growth.",
    tiles: ["followers", "views", "reactions", "sales"],
    cols: ["views", "reactions", "sales"],
    note: "Sales count only posts with a tracked link. LinkedIn does not share clicks, so there are none here.",
    commentsFilter: "linkedin",
    boostable: true,
  },
  instagram: {
    key: "instagram",
    name: "Instagram",
    description: "Your own posts. Boosts and ads are in Growth.",
    tiles: ["views", "reach", "saves", "likesComments"],
    cols: ["views", "reach", "saves", "likesComments"],
    note: "Captions cannot hold links on Instagram, so there are no visits or sales per post here. Followers are not shown here yet.",
    commentsFilter: "instagram",
    boostable: true,
  },
  facebook: {
    key: "facebook",
    name: "Facebook",
    description: "Your own posts. Boosts and ads are in Growth.",
    tiles: ["followers", "views", "clicks", "reactions"],
    cols: ["views", "reach", "clicks", "reactions"],
    note: "Clicks are every click on a post (photo, name or link). Peakhour does not read link clicks alone yet.",
    commentsFilter: "facebook",
    boostable: true,
  },
  threads: {
    key: "threads",
    name: "Threads",
    description: "Your own posts.",
    tiles: [],
    cols: ["views", "likes", "replies", "reposts"],
    boostable: false,
  },
  x: {
    key: "x",
    name: "X",
    description: "Your own posts.",
    tiles: ["views", "reactions", "sales"],
    cols: ["views", "likes", "replies", "reposts", "sales"],
    note: "Followers are not shown: Peakhour does not read them from X yet. Reposts include quotes.",
    commentsFilter: "x",
    boostable: true,
  },
};

export const isChannelPageKey = (v: string): v is ChannelPageKey => Object.hasOwn(CHANNEL_VIEWS, v);

/** What a Threads or TikTok page says in place of numbers. */
export const GAP_NOTE: Partial<Record<ChannelPageKey | "tiktok", string>> = {
  threads: "Threads is not sharing numbers with Peakhour yet. Peakhour does not ask Threads for them yet, so your posts are listed without numbers.",
  tiktok: "TikTok does not share numbers with Peakhour yet. Numbers start once TikTok approves Peakhour. Your posts are listed below.",
};

const sum = (...xs: Array<number | null>): number | null => {
  const have = xs.filter((x): x is number => x !== null);
  return have.length === 0 ? null : have.reduce((a, b) => a + b, 0);
};

/** Likes, comments and shares together: what the Facebook, LinkedIn and X pages call "Reactions". Null when none of the three was read. */
export const reactionsOf = (f: PostFigures): number | null => sum(f.likes, f.comments, f.shares);
/** Likes and comments together (Instagram). */
export const likesCommentsOf = (f: PostFigures): number | null => sum(f.likes, f.comments);

/** The one shared engagement weight (api helpers/post-engagement.ts): likes + 2 x comments + 3 x shares + clicks. Used only to order "Best first". */
export const engagementOf = (f: PostFigures): number => (f.likes ?? 0) + 2 * (f.comments ?? 0) + 3 * (f.shares ?? 0) + (f.clicks ?? 0);

export type PostOrder = "best" | "newest";

/** Posts in the order asked for. "Best first" puts posts whose results were read first, most engagement first; the rest follow newest first. */
export function orderPosts(posts: readonly ChannelPost[], order: PostOrder): ChannelPost[] {
  const byNewest = (a: ChannelPost, b: ChannelPost) => b.publishedAt.localeCompare(a.publishedAt);
  if (order === "newest") return [...posts].sort(byNewest);
  return [...posts].sort((a, b) => {
    if (a.measured !== b.measured) return a.measured ? -1 : 1;
    return engagementOf(b.figures) - engagementOf(a.figures) || byNewest(a, b);
  });
}

export interface TileSpec {
  key: TileKey;
  label: string;
  value?: string;
  delta?: TileDelta;
  source?: string;
  /** The reason there is no number: shown in place of it, never a 0. */
  na?: string;
}

function figureTile(key: TileKey, label: string, now: number | null, prev: number | null, w: ConsoleWindow, source: string, na: string): TileSpec {
  if (now === null) return { key, label, na };
  return { key, label, value: figure(now), delta: deltaOf(now, prev, { vs: w.compareLabel }), source };
}

function salesTile(sales: ChannelPageData["sales"], w: ConsoleWindow): TileSpec {
  if (!sales.everCredited) return { key: "sales", label: "Sales", na: "Not available yet: no order has come from a Peakhour post link yet" };
  const cmp = salesComparable(sales.now, sales.prev);
  return {
    key: "sales",
    label: "Sales",
    value: sales.now.orders === 0 ? "0" : moneyLabel(sales.now.money),
    delta: cmp ? deltaOf(cmp.now, cmp.prev, { vs: w.compareLabel }) : undefined,
    source: `${ordersLabel(sales.now.orders)} · from tracked post links, organic only`,
  };
}

/** The tiles a channel page shows for its answer: the channel's own list, each a number with its change or the reason there is none. */
export function buildTiles(view: ChannelView, data: ChannelPageData, w: ConsoleWindow): TileSpec[] {
  const t = data.totals.now;
  const p = data.totals.prev;
  const what = view.name;
  const notRead = `${what} has not shared this yet`;
  const out: TileSpec[] = [];
  for (const key of view.tiles) {
    switch (key) {
      case "followers": {
        const f = data.followers;
        if (!f || f.latest === null) out.push({ key, label: "Followers", na: `Not available yet: ${what}'s follower count has not been read yet` });
        else
          out.push({
            key,
            label: "Followers",
            value: figure(f.latest),
            delta: f.change === null || f.change === 0 ? undefined : { value: figure(Math.abs(f.change)), tone: f.change > 0 ? "good" : "bad", vs: `in ${w.days} days` },
            source: "as of the latest daily read",
          });
        break;
      }
      case "views":
        out.push(figureTile(key, "Views", t.views, p?.views ?? null, w, `${data.measuredCount} of ${data.postCount} posts read`, notRead));
        break;
      case "reach":
        out.push(figureTile(key, "Reach", t.reach, p?.reach ?? null, w, "different people who saw a post", notRead));
        break;
      case "saves":
        out.push(figureTile(key, "Saves", t.saves, p?.saves ?? null, w, "people keeping a post for later", notRead));
        break;
      case "clicks":
        out.push(figureTile(key, "Clicks", t.clicks, p?.clicks ?? null, w, "any click on a post", notRead));
        break;
      case "reactions":
        out.push(figureTile(key, "Reactions", reactionsOf(t), p ? reactionsOf(p) : null, w, view.key === "x" ? "likes, replies, reposts and quotes" : "likes, comments and shares", notRead));
        break;
      case "likesComments":
        out.push(figureTile(key, "Likes and comments", likesCommentsOf(t), p ? likesCommentsOf(p) : null, w, "on posts in the window", notRead));
        break;
      case "sales":
        out.push(salesTile(data.sales, w));
        break;
    }
  }
  return out;
}

/** The chart's points: one per week with a measured post, the same week of the window before as `prior`. Weeks nobody measured are left out, not drawn as 0. */
export function weeklyPoints(data: ChannelPageData): Array<{ date: string; value: number; prior?: number }> {
  return data.weekly
    .filter((r): r is typeof r & { views: number } => r.views !== null)
    .map((r) => ({ date: r.weekStart, value: r.views, ...(r.prior !== null ? { prior: r.prior } : {}) }));
}

/** The words for the chart's accessible name: what it shows and its newest figure. */
export function chartLabel(name: string, points: ReadonlyArray<{ date: string; value: number }>): string {
  const last = points[points.length - 1];
  return `${name} views by week for posts published in the window${last ? `. The latest week, from ${last.date}, had ${figure(last.value)}` : ""}`;
}

export interface Cell {
  /** The text shown. */
  text: string;
  /** True when it is "not read", drawn quieter. */
  quiet: boolean;
}

const NOT_READ = "–";

/** One cell of the posts table. A figure nobody read is a dash, never 0; a Threads post says "Not shared yet" in one cell (see `rowIsUnshared`). */
export function cellOf(col: ColKey, post: ChannelPost): Cell {
  const f = post.figures;
  const num = (n: number | null): Cell => (post.measured && n !== null ? { text: figure(n), quiet: false } : { text: NOT_READ, quiet: true });
  switch (col) {
    case "views": return num(f.views);
    case "reach": return num(f.reach);
    case "saves": return num(f.saves);
    case "clicks": return num(f.clicks);
    case "likes": return num(f.likes);
    case "replies": return num(f.comments);
    case "reposts": return num(f.shares);
    case "reactions": return num(post.measured ? reactionsOf(f) : null);
    case "likesComments": return num(post.measured ? likesCommentsOf(f) : null);
    case "sales": return post.sales && post.sales.orders > 0 ? { text: `${moneyLabel(post.sales.money)} · ${post.sales.orders}`, quiet: false } : { text: NOT_READ, quiet: true };
  }
}

export const COL_HEADER: Record<ColKey, string> = {
  views: "Views",
  reach: "Reach",
  saves: "Saves",
  clicks: "Clicks",
  reactions: "Reactions",
  likesComments: "Likes, comments",
  likes: "Likes",
  replies: "Replies",
  reposts: "Reposts",
  sales: "Sales",
};

/** Columns the table draws: the channel's own, minus Sales when the business has no credited order (an empty column says nothing). */
export function columnsFor(view: ChannelView, data: ChannelPageData): ColKey[] {
  if (!data.numbers) return [];
  return view.cols.filter((c) => c !== "sales" || data.sales.everCredited);
}

/** The pill on a post, in the words of the design: the tag, or nothing. `days` is the window's length ("this month" only for about a month). */
export function pillOf(tag: PostTag | null, days: number): { tone: "gold" | "ok" | "med"; text: string } | null {
  if (tag === "boost") return { tone: "gold", text: "Worth a boost" };
  if (tag === "best") return { tone: "ok", text: days >= 25 && days <= 31 ? "Best this month" : "Best in this window" };
  if (tag === "low") return { tone: "med", text: "Below usual" };
  return null;
}

/** "28 Nov · photo or video" / "28 Nov · text"; a post made outside Peakhour ends "Posted on Instagram" (one quiet note, no badge). */
export function postMeta(p: ChannelPost, channelName?: string): string {
  const d = new Date(p.publishedAt);
  const day = Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
  return [day, p.hasMedia ? "photo or video" : "text", p.origin === "native" && channelName ? `Posted on ${channelName}` : ""].filter(Boolean).join(" · ");
}

const OUTSIDE_WHY: Record<string, string> = {
  needs_reauth: "Log in to {app} again in Connected accounts.",
  throttled: "{app} asked Peakhour to slow down. It tries again at the next read.",
  no_permission: "Peakhour is not allowed to read them. Reconnect {app} and allow it.",
  no_page: "Choose which account to use in Connected accounts.",
  no_peaks: "You do not have enough Peaks to read them. Add Peaks and it tries again at the next read.",
  price_missing: "The price of reading them is not set yet. It tries again at the next read.",
  price_unavailable: "X price isn't set up. We've told the team.",
  provider_error: "It tries again at the next read.",
  internal_error: "Peakhour couldn't save your {app} posts. We'll try again at the next read.",
};

/** The line shown when reading the posts made outside Peakhour failed: never "no posts". Null when the read did not fail. */
export function outsideFailure(appName: string, outside: ChannelPageData["outside"]): { title: string; why: string } | null {
  if (!outside || outside.state !== "failed") return null;
  const why = (OUTSIDE_WHY[outside.reason ?? ""] ?? OUTSIDE_WHY.provider_error!).replace("{app}", appName);
  const day = lastReadDay(outside.lastOkAt);
  return { title: `Couldn't read your ${appName} posts.`, why: `${why}${day ? ` Last read ${day}.` : ""}` };
}

/** "12 Dec" for the day the posts were last read, or null when never. */
function lastReadDay(lastOkAt: string | null | undefined): string | null {
  const d = lastOkAt ? new Date(lastOkAt) : null;
  return d && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(d) : null;
}

/**
 * The small note under the Posts table: where the posts come from and how fresh they are. ★It says what the table HOLDS: `hasOutside` is whether any listed row is a post the merchant made on
 * the app themselves (rows read earlier stay listed after a read fails or the switch goes off).
 */
export function postsFootnote(channel: ChannelPageKey, appName: string, outside: ChannelPageData["outside"], hasOutside = false): string {
  if (channel === "linkedin") return "Posts from your LinkedIn Pages.";
  // X posts made outside Peakhour never have views (they are not read), so on X the numbers are only those of posts made with Peakhour
  const numbers = channel === "x" ? " Numbers are read once a day for posts made with Peakhour." : " Numbers are read once a day.";
  const mine = `Posts made with Peakhour and posts you made on ${appName} yourself.`;
  if (outside?.state === "ok") return `${mine}${numbers}`;
  if (hasOutside) {
    // the table holds earlier outside posts: a failed read says how recent they are, never that nothing is there
    if (outside?.state === "failed") {
      const day = lastReadDay(outside.lastOkAt);
      return `${mine} ${day ? `Last read ${day}; newer` : "Newer"} posts you made yourself are not listed yet.${numbers}`;
    }
    const how = outside?.state === "off" ? ` Turn on "Read my ${appName} posts" in ${appName} settings to keep them up to date.` : "";
    return `${mine} Newer posts you made yourself are not listed.${how}${numbers}`;
  }
  // the table holds none: say so (off names the switch; a failed read has its own line above the table)
  const how = outside?.state === "off" ? ` Turn on "Read my ${appName} posts" in ${appName} settings.` : "";
  return `Posts made with Peakhour. Posts you made on ${appName} yourself are not listed.${how}${numbers}`;
}

/** The link to Create for this channel (`?channel=`). Create (write once, then repurpose) does not read it yet; the link is harmless there and ticking the channel is a follow-up. */
export function newPostHref(channel: string): string {
  return `${CONTENT_CREATE}?${new URLSearchParams({ channel }).toString()}`;
}

/** Create at the TikTok choices step for one saved post (who can see it, comments, Duet, Stitch, promo label). */
export function tiktokFinishHref(itemId: string): string {
  return `${CONTENT_CREATE}?${new URLSearchParams({ item: itemId }).toString()}`;
}

/** The title the api gives a post with no words (an outside post, or a Peakhour post that went out as a picture only; mig 2330). It is a label, never the post's words. */
export const NO_TEXT_TITLE = "Post without text";

/** "Reuse": Create with the post's own words in the box. */
export function reuseHref(channel: string, post: Pick<ChannelPost, "text" | "title"> & { origin?: ChannelPost["origin"] }, channelName: string): string {
  // a post with no words (outside or Peakhour) has nothing to hand to Create (its title is "Post without text", not its words); a post with words but a title of its own falls back to the title
  const text = post.origin === "native" || post.title === NO_TEXT_TITLE ? post.text : post.text || post.title;
  const q = new URLSearchParams({ channel, ...(text ? { text } : {}), label: `A ${channelName} post you can reuse` });
  return `${CONTENT_CREATE}?${q.toString()}`;
}

/** "Boost": Facebook and Instagram posts open Growth's boost flow with the post chosen; every other channel opens Growth's decisions, where the boost is proposed and priced. */
export function boostHref(channel: ChannelPageKey, post: Pick<ChannelPost, "platformPostId" | "title">): string {
  if ((channel === "facebook" || channel === "instagram") && post.platformPostId && META_POST_ID.test(post.platformPostId)) {
    return boostInGrowthHref({ id: post.platformPostId, label: post.title });
  }
  return `${GROWTH_HOME}/decisions`;
}

/** Comments on this channel, in Content > Comments under its filter (X mentions are that filter). */
export function commentsHref(filter: string): string {
  return `${CONTENT_COMMENTS}?channel=${filter}`;
}

const WORK_PILL: Record<WorkRow["kind"], { tone: "ok" | "med" | "info"; text: string }> = {
  best: { tone: "ok", text: "Did best" },
  worst: { tone: "med", text: "Did least" },
  improving: { tone: "ok", text: "Improving" },
  declining: { tone: "med", text: "Slipping" },
  attention: { tone: "info", text: "Check" },
};
export const workPill = (k: WorkRow["kind"]) => WORK_PILL[k];

/** "Thu 3 Dec, 9:30" in the viewer's time zone. */
export function whenLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = formatInBusinessZone(d, "en-GB", { weekday: "short", day: "numeric", month: "short" });
  const time = formatInBusinessZone(d, "en-GB", { hour: "numeric", minute: "2-digit", hour12: false });
  return `${day}, ${time}`;
}

