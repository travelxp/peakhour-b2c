import type { ShortlistItem } from "@/lib/api/creative-studio";
import { channelLabel } from "@/lib/studio-publish";

/** The tabs of the Shortlist: previews waiting on a post, the finals already made, and previews that are for no post yet. */
export type ShortlistTab = "waiting" | "finals" | "scratch";
export const SHORTLIST_TABS: ShortlistTab[] = ["waiting", "finals", "scratch"];
export const isShortlistTab = (v: unknown): v is ShortlistTab => typeof v === "string" && (SHORTLIST_TABS as string[]).includes(v);

/** A preview is for no post when the api says so (`post: null`). An api that predates the field has no `post` at all: its previews stay under "Waiting on you". */
export const isForNoPost = (i: ShortlistItem): boolean => i.post === null;

export interface ShortlistFilters {
  tab: "waiting" | "scratch";
  /** A channel key, or null for every channel. */
  channel: string | null;
  query: string;
  /** More filters. */
  waitingLongOnly: boolean;
  changedOnly: boolean;
}

export const NO_FILTERS: Omit<ShortlistFilters, "tab"> = { channel: null, query: "", waitingLongOnly: false, changedOnly: false };

const norm = (s: string): string => s.toLocaleLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").trim();

/** The text a search looks in: the preview's name, its product, its post and the post's channels. */
function haystack(i: ShortlistItem): string {
  return norm([i.headline, i.productTitle ?? "", i.post?.title ?? "", ...(i.post?.channels ?? []).map(channelLabel)].join(" "));
}

/** The rows of one tab, narrowed by channel, search and More filters. The api's order (newest heart first) is kept. */
export function filterShortlist(items: ShortlistItem[], f: ShortlistFilters): ShortlistItem[] {
  const q = norm(f.query);
  return items.filter((i) => {
    if (f.tab === "scratch" ? !isForNoPost(i) : isForNoPost(i)) return false;
    // the channel chips belong to the waiting tab only: a channel left over from it never empties "Not for a post yet"
    if (f.tab === "waiting" && f.channel && !(i.post?.channels ?? []).includes(f.channel)) return false;
    if (q && !haystack(i).includes(q)) return false;
    if (f.waitingLongOnly && !i.waitingLong) return false;
    if (f.changedOnly && !i.lapsed) return false;
    return true;
  });
}

/** How many posts (one creative each) the rows are for. */
export const postCount = (items: ShortlistItem[]): number => new Set(items.map((i) => i.creativeId)).size;

/** "2 posts", "1 post". */
export const postsLabel = (n: number): string => `${n} ${n === 1 ? "post" : "posts"}`;

/** The channels the waiting previews are for, in the order they first appear, as chips. */
export function channelChips(items: ShortlistItem[]): Array<{ key: string; label: string }> {
  const seen = new Set<string>();
  for (const i of items) for (const c of i.post?.channels ?? []) seen.add(c);
  return [...seen].map((key) => ({ key, label: channelLabel(key) }));
}

/** "3 kept · pick 1 for the final" under a post's heading. */
export function keptLine(n: number): string {
  return `${n} kept · pick 1 for the final`;
}

/** "Instagram · 12 Dec": the channels and the day of a post, the parts it has. */
export function postMeta(post: NonNullable<ShortlistItem["post"]>): string {
  const day = post.day ? new Date(post.day).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" }) : "";
  return [post.channels.map(channelLabel).join(", "), day].filter(Boolean).join(" · ");
}

/** The ceiling of a price that is "up to": rounded UP to the next 5, never below the real figure (owner rule), so the confirm never promises less than it may charge. */
export const ceilToFive = (peaks: number): number => (peaks <= 0 ? 0 : Math.max(5, Math.ceil(peaks / 5) * 5));
