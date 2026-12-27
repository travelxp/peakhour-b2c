import type { PickedValue } from "@/lib/channel-settings-spec";

/** The "Boost a post" start of the new campaign flow. The channel pages link here with the post already chosen. */
export const NEW_CAMPAIGN_ROUTE = "/dashboard/growth/campaigns/new";

/** A post Meta can boost: a Facebook Page post is `<pageId>_<postId>`, an Instagram post is its media id (digits only). Matches the api's `boostedPostOf`. */
export const META_POST_ID = /^(?:\d{1,32}_\d{1,32}|\d{1,32})$/;
export const metaPostKind = (id: string): "facebook" | "instagram" => (id.includes("_") ? "facebook" : "instagram");

/** "Open in Growth" from a Facebook or Instagram post: the Boost a post goal on Instagram and Facebook, with this post chosen. Spends nothing; the plan is reviewed first. */
export function boostInGrowthHref(post: { id: string; label?: string }): string {
  const q = new URLSearchParams({ goal: "boost_post", channel: "meta", post: post.id });
  const label = post.label?.trim();
  if (label) q.set("label", label.slice(0, 80));
  return `${NEW_CAMPAIGN_ROUTE}?${q.toString()}`;
}

/** The post a link names, or null when it names none or one Peakhour cannot boost. Only a link's own shape is trusted: the plan page lists the business's real posts. */
export function boostPostFromParams(get: (k: string) => string | null | undefined): PickedValue | null {
  if (get("goal") !== "boost_post") return null;
  const id = get("post")?.trim();
  if (!id || !META_POST_ID.test(id)) return null;
  const label = get("label")?.trim();
  return { id, ...(label ? { label: label.slice(0, 200) } : {}) };
}

export interface BoostableRow {
  id: string;
  text?: string;
  date: string;
  likes?: number;
  comments?: number;
}

/**
 * The one post a channel page suggests boosting. Where the page's own numbers say a post is working (Instagram lists its likes and comments), it is the post with the most of
 * them; where they are not listed (Facebook's list has none), it is the newest post with words in it, and the page says so rather than claiming it is working.
 */
export function boostSuggestion(rows: readonly BoostableRow[]): { row: BoostableRow; working: boolean; likes: number; comments: number } | null {
  const score = (r: BoostableRow) => (r.likes ?? 0) + (r.comments ?? 0);
  const best = rows.reduce<BoostableRow | null>((a, r) => (score(r) > (a ? score(a) : 0) ? r : a), null);
  if (best) return { row: best, working: true, likes: best.likes ?? 0, comments: best.comments ?? 0 };
  const newest = rows.filter((r) => r.text?.trim()).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0];
  return newest ? { row: newest, working: false, likes: 0, comments: 0 } : null;
}
