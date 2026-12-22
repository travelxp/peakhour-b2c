import type { ContentChannelKey } from "@/lib/content-console";

/** One published post with the numbers its channel shares. `null` means the channel did not share it (never 0). */
export interface PostRow {
  id: string;
  channel: ContentChannelKey;
  title: string;
  publishedAt: string | null;
  views: number | null;
  engagements: number | null;
  /** Newsletter issues: unique opens (never views). */
  opens?: number | null;
  /** Sales credited to this post by its link's tag. Null/absent when none was credited. */
  sales?: { orders: number; money: Array<{ currency: string; amount: string }> } | null;
}

/** The best `n` posts by views; posts with no views figure are left out. */
export function topPosts(posts: readonly PostRow[], n: number): PostRow[] {
  return posts
    .filter((p) => p.views !== null)
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
    .slice(0, n);
}

/**
 * The best `n` posts across channels: most engagement first (a newsletter issue's engagement is its clicks, and its opens stand in for views), then most views.
 * A post with no figure at all is left out; a post whose engagement was not shared sorts after the ones that have it.
 */
export function bestPosts(posts: readonly PostRow[], n: number): PostRow[] {
  const seen = (p: PostRow) => p.views !== null || p.engagements !== null || (p.opens ?? null) !== null;
  return posts
    .filter(seen)
    .sort((a, b) => (b.engagements ?? -1) - (a.engagements ?? -1) || (b.views ?? b.opens ?? -1) - (a.views ?? a.opens ?? -1))
    .slice(0, n);
}

const cell = (v: string | number | null | undefined): string => {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV for "Download CSV": channel totals, a blank line, then the posts. A figure that was not shared is an empty cell, never 0. */
export function resultsCsv(
  channels: ReadonlyArray<{ channel: string; views: number | null; engagements: number | null; followers: number | null }>,
  posts: readonly PostRow[],
): string {
  const lines: string[] = [["Channel", "Followers", "Views", "Engagements"].join(",")];
  for (const c of channels) lines.push([c.channel, c.followers, c.views, c.engagements].map(cell).join(","));
  lines.push("");
  lines.push(["Post", "Channel", "Published", "Views", "Engagements"].join(","));
  for (const p of posts) lines.push([p.title.replace(/\s+/g, " ").trim(), p.channel, p.publishedAt?.slice(0, 10) ?? "", p.views, p.engagements].map(cell).join(","));
  return lines.join("\n");
}

/** The Monday (UTC) of the week a day falls in, as YYYY-MM-DD. */
export function weekStart(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/** Views per week from posts, summed by the week each post was PUBLISHED in (lifetime views of that post). Posts without views or a date are left out; weeks come out oldest first. */
export function viewsByWeek(posts: readonly PostRow[]): { date: string; value: number }[] {
  const by = new Map<string, number>();
  for (const p of posts) {
    if (p.views === null || !p.publishedAt) continue;
    const k = weekStart(p.publishedAt);
    by.set(k, (by.get(k) ?? 0) + p.views);
  }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value }));
}
