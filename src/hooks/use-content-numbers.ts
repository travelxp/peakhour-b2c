"use client";

import { useQuery } from "@tanstack/react-query";
import { metaContentApi, type InsightWindow } from "@/lib/api/meta-content";
import { linkedInContentApi } from "@/lib/api/linkedin-content";
import { tiktokContentApi } from "@/lib/api/tiktok-content";
import { feedMayBeCut, inDayRange, linkedInWindowSums, type ContentChannelKey } from "@/lib/content-console";
import type { ConsoleWindow } from "@/components/console/window";

/**
 * The per-channel numbers behind Content home and Content Results: views and engagements for the window and the one before.
 *
 * SOURCES TODAY (one read per channel, each only when the channel is connected):
 *  - Facebook: GET /v1/meta/content/pages/:id/insights (media views, post engagements, followers) for the active Page.
 *  - Instagram: GET /v1/meta/content/instagram/:id/insights (views, interactions, followers) for the active account.
 *  - LinkedIn: GET /v1/linkedin/content/feed, the published posts with their lifetime impressions and reactions; a post counts in the
 *    window it was PUBLISHED in. There is no follower figure.
 *  - TikTok: GET /v1/tiktok/content/insights, recent videos with view counts by create time.
 *
 * MISSING (api gaps, reported): X and the newsletter report no views here; no endpoint credits site visits, leads or sales to a
 * post (api rows CX-5/CX-6, CB-10); there is no follower series for a trend chart. Those render as "not available" with the reason.
 */

export interface ChannelNumbers {
  key: ContentChannelKey;
  status: "ok" | "error" | "loading" | "na";
  /** Why there is no number (status "na" or "error"). */
  reason?: string;
  views: number | null;
  prevViews: number | null;
  engagements: number | null;
  prevEngagements: number | null;
  followers: number | null;
  /** Set when the figures cover less than the window ("posts published in the window, newest 50"). */
  note?: string;
}

const na = (key: ContentChannelKey, reason: string): ChannelNumbers => ({
  key, status: "na", reason, views: null, prevViews: null, engagements: null, prevEngagements: null, followers: null,
});
const loading = (key: ContentChannelKey): ChannelNumbers => ({
  key, status: "loading", views: null, prevViews: null, engagements: null, prevEngagements: null, followers: null,
});

const yesterday = () => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) - 86_400_000).toISOString().slice(0, 10);

function metaWindows(w: ConsoleWindow): { cur: InsightWindow; prev: InsightWindow | null } {
  const y = yesterday();
  const until = w.to > y ? y : w.to;
  return {
    cur: { since: w.from, until },
    prev: w.prevFrom && w.prevTo ? { since: w.prevFrom, until: w.prevTo } : null,
  };
}

const QUERY = { staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: 1 } as const;

export function useContentNumbers(w: ConsoleWindow, connected: ReadonlySet<ContentChannelKey> | null): ChannelNumbers[] {
  const { cur, prev } = metaWindows(w);
  const on = (k: ContentChannelKey) => connected?.has(k) ?? false;

  const fb = useQuery({
    queryKey: ["content-numbers", "facebook", cur.since, cur.until, prev?.since ?? null],
    enabled: on("facebook"),
    ...QUERY,
    queryFn: async () => {
      const pages = await metaContentApi.pages();
      const id = pages.activePageId ?? pages.pages[0]?.id;
      if (!id) return null;
      const [now, before] = await Promise.all([
        metaContentApi.pageInsights(id, cur),
        prev ? metaContentApi.pageInsights(id, prev) : Promise.resolve(null),
      ]);
      return { now: now.insights, before: before?.insights ?? null };
    },
  });

  const ig = useQuery({
    queryKey: ["content-numbers", "instagram", cur.since, cur.until, prev?.since ?? null],
    enabled: on("instagram"),
    ...QUERY,
    queryFn: async () => {
      const accounts = await metaContentApi.instagramAccounts();
      const id = accounts.activeAccountId ?? accounts.accounts[0]?.id;
      if (!id) return null;
      const [now, before] = await Promise.all([
        metaContentApi.igInsights(id, cur),
        prev ? metaContentApi.igInsights(id, prev) : Promise.resolve(null),
      ]);
      return { now: now.insights, before: before?.insights ?? null };
    },
  });

  const li = useQuery({
    queryKey: ["content-numbers", "linkedin"],
    enabled: on("linkedin"),
    ...QUERY,
    queryFn: () => linkedInContentApi.feed({ limit: 50 }),
  });

  const tt = useQuery({
    queryKey: ["content-numbers", "tiktok"],
    enabled: on("tiktok"),
    ...QUERY,
    queryFn: () => tiktokContentApi.insights(),
  });

  const out: ChannelNumbers[] = [];

  // LinkedIn
  if (!on("linkedin")) out.push(na("linkedin", "Not connected."));
  else if (li.isError) out.push({ ...na("linkedin", "Couldn't read LinkedIn posts."), status: "error" });
  else if (!li.data) out.push(loading("linkedin"));
  else {
    const now = linkedInWindowSums(li.data.posts, w.from, w.to);
    const before = w.prevFrom && w.prevTo ? linkedInWindowSums(li.data.posts, w.prevFrom, w.prevTo) : null;
    const cut = feedMayBeCut(li.data.posts, li.data.nextCursor !== null, w.prevFrom ?? w.from);
    out.push({
      key: "linkedin", status: "ok", views: now.views, prevViews: before ? before.views : null,
      engagements: now.engagements, prevEngagements: before ? before.engagements : null, followers: null,
      note: cut ? "Posts published in the window, newest 50 only" : "Posts published in the window",
    });
  }

  // Instagram
  if (!on("instagram")) out.push(na("instagram", "Not connected."));
  else if (ig.isError) out.push({ ...na("instagram", "Couldn't read Instagram numbers."), status: "error" });
  else if (ig.isPending) out.push(loading("instagram"));
  else if (!ig.data) out.push(na("instagram", "No Instagram account is linked."));
  else {
    out.push({
      key: "instagram", status: "ok", views: ig.data.now.views, prevViews: ig.data.before?.views ?? null,
      engagements: ig.data.now.totalInteractions, prevEngagements: ig.data.before?.totalInteractions ?? null,
      followers: ig.data.now.followers,
      ...(ig.data.now.views == null ? { note: "Instagram did not share views for this window" } : {}),
    });
  }

  // Facebook
  if (!on("facebook")) out.push(na("facebook", "Not connected."));
  else if (fb.isError) out.push({ ...na("facebook", "Couldn't read Facebook numbers."), status: "error" });
  else if (fb.isPending) out.push(loading("facebook"));
  else if (!fb.data) out.push(na("facebook", "No Facebook Page is linked."));
  else {
    out.push({
      key: "facebook", status: "ok", views: fb.data.now.mediaViews?.total ?? null, prevViews: fb.data.before?.mediaViews?.total ?? null,
      engagements: fb.data.now.postEngagements?.total ?? null, prevEngagements: fb.data.before?.postEngagements?.total ?? null,
      followers: fb.data.now.followers,
    });
  }

  // X: no numbers read here.
  out.push(on("x") ? na("x", "X views are not read here yet.") : na("x", "Not connected."));

  // TikTok
  if (!on("tiktok")) out.push(na("tiktok", "Not connected."));
  else if (tt.isError) out.push({ ...na("tiktok", "Couldn't read TikTok numbers."), status: "error" });
  else if (!tt.data) out.push(loading("tiktok"));
  else if (tt.data.missingScopes.length > 0 || !tt.data.account) {
    out.push(na("tiktok", "TikTok shares numbers once its review finishes."));
  } else {
    const sum = (from: string, to: string) =>
      tt.data!.videos
        .filter((v) => v.createTime && inDayRange(new Date(v.createTime * 1000).toISOString(), from, to))
        .reduce((n, v) => n + (v.viewCount ?? 0), 0);
    out.push({
      key: "tiktok", status: "ok", views: sum(w.from, w.to), prevViews: w.prevFrom && w.prevTo ? sum(w.prevFrom, w.prevTo) : null,
      engagements: null, prevEngagements: null, followers: tt.data.account.followerCount ?? null, note: "Recent videos published in the window",
    });
  }

  // Newsletter
  out.push(on("beehiiv") ? na("beehiiv", "Newsletter opens are on the Newsletter page.") : na("beehiiv", "Not connected."));

  return out;
}

/** Sum a figure over the channels that reported it; null when none did (never 0 for "nobody reported"). */
export function sumFigure(rows: readonly ChannelNumbers[], pick: (r: ChannelNumbers) => number | null): number | null {
  let any = false;
  let n = 0;
  for (const r of rows) {
    const v = r.status === "ok" ? pick(r) : null;
    if (v == null) continue;
    any = true;
    n += v;
  }
  return any ? n : null;
}

/** Sum a figure now and before over the channels that reported BOTH, so a delta never compares different sets of channels. */
export function sumPair(
  rows: readonly ChannelNumbers[],
  now: (r: ChannelNumbers) => number | null,
  before: (r: ChannelNumbers) => number | null,
): { now: number | null; prev: number | null } {
  let n = 0;
  let p = 0;
  let any = false;
  let anyPrev = false;
  for (const r of rows) {
    if (r.status !== "ok") continue;
    const a = now(r);
    if (a == null) continue;
    any = true;
    n += a;
    const b = before(r);
    if (b != null) {
      anyPrev = true;
      p += b;
    }
  }
  return { now: any ? n : null, prev: any && anyPrev ? p : null };
}
