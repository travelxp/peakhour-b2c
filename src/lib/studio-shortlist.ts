import type { ShortlistItem } from "@/lib/api/creative-studio";
import { channelLabel } from "@/lib/studio-publish";
import { CREATIVE_PAGE_COPY } from "@/lib/studio-creative-copy";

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

/** The text a search looks in: the preview's name, its product, its note, its post and the post's channels. */
function haystack(i: ShortlistItem): string {
  return norm([i.headline, i.productTitle ?? "", i.note ?? "", i.post?.title ?? "", ...(i.post?.channels ?? []).map(channelLabel)].join(" "));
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

/** "P2": the preview's number in its plan. Nothing from an api that predates the position. */
export const previewTag = (i: ShortlistItem): string | null => (i.position ? `P${i.position}` : null);

/** The day a heart was given, as "28 Nov" in the business's own time zone (never the browser's). Empty when it has none. */
export function heartDay(iso: string | null, zone: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: zone });
  } catch {
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
  }
}

/** "Preview 2 of 4 · Christmas hamper teaser": where this preview stands in its plan, and the post it is for. The count is left out when the api did not say it. */
export function previewKicker(i: ShortlistItem, postTitle: string): string {
  const place = i.position && i.total ? `Preview ${i.position} of ${i.total}` : "Preview";
  return postTitle ? `${place} · ${postTitle}` : place;
}

/** "Preview · square post": what the picture is. */
export const shapeLine = (i: ShortlistItem): string => {
  const shape = i.kind === "words" || !i.format ? undefined : CREATIVE_PAGE_COPY.brief.formats[i.format];
  return shape ? `Preview · ${shape}` : "Preview";
};

/** The second line of a list row: the preview's own note, else its product. */
export const rowNote = (i: ShortlistItem): string => i.note || i.productTitle || "";

/** Where the final goes, in the words of the plan: a post with a day names it. */
export function finalLands(i: ShortlistItem): string {
  // no post to attach to (a preview for none yet): only the Drive sentence, whatever the use says
  if (i.post === null) return i.use === "ad" ? "It is saved in Drive under Made in Studio. From the final you can offer it as an ad." : "It is saved in Drive under Made in Studio.";
  const day = i.post?.day ? new Date(i.post.day).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" }) : "";
  if (i.use === "ad") return "It is saved in Drive under Made in Studio. From the final you can offer it as an ad.";
  if (i.use === "drive") return "It is saved in Drive under Made in Studio.";
  if (i.post?.planned) return `It is saved in Drive under Made in Studio and attached to the post${day ? ` planned for ${day}` : ""}.`;
  return "It is saved in Drive under Made in Studio and attached to the post.";
}
