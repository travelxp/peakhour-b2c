import { PILLAR_COPY, SUB_COPY, navCopy, type NavCopy } from "@/lib/nav-copy";

/**
 * The Console's "We couldn't find that page": what to offer instead.
 *
 * A GUESS BEFORE A MENU. The page matches the link against the pages we know and the pages that moved, and offers one; when nothing is close it
 * offers none (never a wrong one). The five pages under it are the same for every link.
 */

/**
 * The five places most merchants are looking for when a link is stale. Real routes. The name is the sidebar's own (nav-copy, a test holds it), so the
 * 404 calls each page what the sidebar does; the line under it is the page's job in a few plain words.
 */
const HINTS = [
  ["/dashboard/overview", "What needs you today"],
  ["/dashboard/content/plan", "Ideas and dates for the weeks ahead"],
  ["/dashboard/content", "Posts, comments and results"],
  ["/dashboard/growth", "Ads and what they bring in"],
  ["/dashboard/integrations", "Instagram, Shopify and everything else you connected"],
] as const;

export const NOT_FOUND_DESTINATIONS = HINTS.map(([href, hint]) => {
  const copy = navCopy(href);
  if (!copy) throw new Error(`nav-copy has no entry for ${href}`);
  return { href, label: copy.label, hint };
});

export interface Guess {
  href: string;
  /** "Drive â€º Made in Studio" */
  where: string;
  /** "The Studio Library moved here" */
  why: string;
}

/** Pages that moved or were folded into another, where a stale link still lands in the 404. Each target is a real route. */
const MOVED: ReadonlyArray<{ from: RegExp; to: Guess }> = [
  { from: /^\/dashboard\/studio\/(library|files)(\/|$)/, to: { href: "/dashboard/drive?filter=studio", where: "Drive › Made in Studio", why: "The Studio Library moved here" } },
  { from: /^\/dashboard\/media(\/|$)/, to: { href: "/dashboard/drive", where: "Drive", why: "Media is Drive now" } },
  { from: /^\/dashboard\/content\/x-ads(\/|$)/, to: { href: "/dashboard/growth/campaigns", where: "Growth › Ad campaigns", why: "Ads of every channel live here now" } },
  { from: /^\/dashboard\/commerce\/demand(\/|$)/, to: { href: "/dashboard/inbox/asks", where: "Inbox › What customers ask about", why: "What shoppers asked for moved here" } },
];

const clean = (path: string): string => (path.split(/[?#]/)[0] ?? "").toLowerCase().replace(/\/+$/, "") || "/";

/** The label a known page shows: "Content â€º Comments" for a sub-page, "Drive" for a pillar. */
function whereOf(href: string, copy: NavCopy): string {
  const parent = Object.keys(PILLAR_COPY)
    .filter((p) => href !== p && href.startsWith(p + "/"))
    .sort((a, b) => b.length - a.length)[0];
  return parent ? `${PILLAR_COPY[parent]!.label} â€º ${copy.label}` : copy.label;
}

/** Edit distance, capped: two words are alike when a typo or two apart. */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 99;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length]!;
}

/**
 * The page the link was most likely for, or null. In order: a page that moved; a known page next to the link (the same parent) whose name is a typo
 * or two away from the link's last word. Nothing else is guessed: a link under Growth is not offered Growth just because of where it starts, since
 * that would be a wrong guess as often as a right one, and "no close match" is a true answer.
 */
export function guessDestination(path: string): Guess | null {
  const p = clean(path);
  if (!p.startsWith("/dashboard")) return null;
  for (const m of MOVED) if (m.from.test(p)) return m.to;

  const known = { ...PILLAR_COPY, ...SUB_COPY };
  const hrefs = Object.keys(known).filter((h) => !h.includes("["));
  const last = p.split("/").filter(Boolean).pop() ?? "";
  if (last && last !== "dashboard" && last.length >= 4) {
    const parentOf = (h: string) => h.split("/").slice(0, -1).join("/");
    const mine = p.split("/").slice(0, -1).join("/");
    const near = hrefs
      .map((h) => ({ h, d: distance(h.split("/").pop() ?? "", last), sameParent: parentOf(h) === mine }))
      .filter((x) => x.d <= (last.length >= 7 ? 2 : 1) && x.h !== p)
      .sort((a, b) => Number(b.sameParent) - Number(a.sameParent) || a.d - b.d)[0];
    if (near && (near.sameParent || near.d === 0)) return { href: near.h, where: whereOf(near.h, known[near.h]!), why: "Closest to the link you opened" };
  }
  return null;
}

/** Only a link of this shape is worth asking the api about ("is this in another of your businesses?"). */
export const OWNER_LOOKUP_PATH = /^\/dashboard\/strategist\/[a-f0-9]{24}\/?$/i;
