import { fmtNum } from "@/lib/number-format";
/**
 * Posting to X, in Peaks (MR-X1): the X card's data and wording.
 *
 * The api is `GET /v1/x/content/posting` (the two prices from the rate card and the "posts with links" switch),
 * `PUT /v1/x/content/posting/links` and `POST /v1/x/content/posting/quote`. NO PRICE IS TYPED HERE: every number on screen is the api's,
 * which reads the rate card. A price that is null (no row) is said, never shown as 0 or hidden.
 */

export interface XPostingPrices {
  /** Peaks for a post with no link. */
  plain: number | null;
  /** Peaks for a post with a link. */
  link: number | null;
}

export interface XPostingStatus {
  connected: boolean;
  connectionId: string | null;
  prices: XPostingPrices;
  linksEnabled: boolean;
}

export interface XPostQuote {
  allowed: boolean;
  /** x_link_held | x_price_missing | x_no_peaks | not_connected */
  reason?: string;
  message?: string;
  total: number | null;
  posts: Array<{ hasLink: boolean; peaks: number | null }>;
}

/** The scheduler's code for a post held because it has a link while the switch is off. */
export const X_LINK_HELD_CODE = "validation_x_link_held";

export const peaksWord = (n: number): string => `${fmtNum(n)} Peak${n === 1 ? "" : "s"}`;

export const X_POSTING_COPY = {
  title: "Posting to X",
  intro: "Each post Peakhour publishes to X uses Peaks. X charges a lot more for a post that has a link in it, so links are off until you turn them on.",
  switchLabel: "Posts with links",
  switchHelp: "While this is off, Peakhour never sends a link to X.",
  on: "On",
  off: "Off",
  connectFirst: "Connect your X account first, then come back here to set up posting.",
  noPrice: "The price of an X post is not set yet, so posts cannot be sent.",
  confirmTitle: "Turn on posts with links?",
  yes: "Yes",
  no: "No",
  loadFailed: "X posting could not be loaded.",
} as const;

/** "Posts: 20 Peaks each. Posts with a link: 240 Peaks each." */
export function priceLine(p: XPostingPrices): string | null {
  if (p.plain === null && p.link === null) return null;
  const plain = p.plain === null ? "Posts: price not set." : `Posts: ${peaksWord(p.plain)} each.`;
  const link = p.link === null ? "Posts with a link: price not set." : `Posts with a link: ${peaksWord(p.link)} each.`;
  return `${plain} ${link}`;
}

/** The X row's price chip: "X posts · 20 Peaks each". Null when the price is not set (the card says so; the row stays quiet rather than inventing one). */
export function rowPriceLine(p: XPostingPrices): string | null {
  return p.plain === null ? null : `X posts · ${peaksWord(p.plain)} each`;
}

/** The one plain sentence in the confirmation, with the price. */
export function confirmSentence(p: XPostingPrices): string {
  return p.link === null
    ? "X charges more for a post with a link, so each one will use more Peaks."
    : `Each post with a link will use ${peaksWord(p.link)}, instead of ${p.plain === null ? "the usual price" : peaksWord(p.plain)} for a post without one.`;
}

/** What the composer shows under a draft: "This post costs 20 Peaks" / "240 Peaks, it has a link". */
export function postCostLine(q: Pick<XPostQuote, "total" | "posts"> | undefined): string | null {
  if (!q || q.total === null || q.posts.length === 0) return null;
  const links = q.posts.filter((p) => p.hasLink).length;
  if (q.posts.length === 1) return links === 1 ? `This post costs ${peaksWord(q.total)}: it has a link.` : `This post costs ${peaksWord(q.total)}.`;
  const tail = links > 0 ? ` ${links} ${links === 1 ? "post has" : "posts have"} a link.` : "";
  return `This thread costs ${peaksWord(q.total)} (${q.posts.length} posts).${tail}`;
}

/** The choice buttons on a post held for its link. */
export const heldChoiceLabels = (link: number | null): { without: string; with: string } => ({
  without: "Post without the link",
  with: link === null ? "Post with the link" : `Post with the link: ${peaksWord(link)}`,
});

export const HELD_COPY = {
  title: "Held: this post has a link",
  body: "Posts with links are off for X, so Peakhour did not send it. Nothing has been changed. Choose what to do.",
  withNote: "Posting with the link is for this post only. It does not turn links on.",
} as const;

/** The api's own sentence when it sent one, else a next step: never a bare code. */
export function xPostingErrorMessage(err: unknown): string {
  const m = (err as { message?: unknown } | null)?.message;
  return typeof m === "string" && m.trim() ? m : "That did not work. Check your connection and try again.";
}

// ── Reading the posts you make on X yourself (lane NP) ─────────────────────────────────────────────
// `GET /v1/x/content/posting/outside-posts` and `PUT` the same path `{ enabled }`. X bills every post it returns, so the read is OFF until the owner or an admin turns it on with the
// price in front of them. The price is the api's (the rate card), never typed here.

export interface XOutsidePostsStatus {
  /** True only for an ACTIVE X login (the one the switch can be turned on for). */
  connected: boolean;
  /** The only X login is expired or needs signing in again: show "Reconnect X" instead of the switch. */
  needsReconnect?: boolean;
  enabled: boolean;
  /** "Also read views and likes" (lane XF): on only while `enabled` is. Off for every existing merchant. Priced by the same `peaksPerUnit` / `postsPerUnit`. */
  views?: boolean;
  /** Peaks for each `postsPerUnit` posts X returns; null = no price row, so it cannot be turned on. */
  peaksPerUnit: number | null;
  postsPerUnit: number;
}

export const X_OUTSIDE_COPY = {
  title: "Posts you make on X yourself",
  intro: "Peakhour can read the posts you make on X directly, so they show in Posts and in your results. X charges for every post it returns, so this is off until you turn it on.",
  switchLabel: "Read my X posts",
  switchHelp: "Peakhour reads the posts you make on X, once a day, and lists them here. It reads only new posts, and you pay in Peaks for every post X returns (the price is shown above). X doesn't share views for these posts.",
  confirmTitle: "Turn on reading your X posts?",
  noPrice: "The price of reading your X posts is not set yet, so it cannot be turned on.",
  connectFirst: "Connect your X account first.",
  reconnect: "Reconnect X",
  reconnectHelp: "Your X login needs signing in again before this can be turned on.",
  loadFailed: "This setting could not be loaded.",
  refreshFailed: "Saved. We could not check it again just now; reload to confirm.",
  yes: "Yes",
  no: "No",
} as const;

/** The second choice under the read switch (lane XF). The price in the label is the api's (the same rate row), never typed here. */
export const X_VIEWS_COPY = {
  help: "X shows how many people saw each post and how many liked it. Each post is read once, and you pay for every post X returns.",
  confirmTitle: "Also read views and likes?",
} as const;

/** "Also read views and likes 2 days after each post (+60 Peaks per 10 posts)", or the same without a price when there is none. */
export function viewsLabel(s: Pick<XOutsidePostsStatus, "peaksPerUnit" | "postsPerUnit">): string {
  const base = "Also read views and likes 2 days after each post";
  if (s.peaksPerUnit === null) return base;
  return `${base} (+${peaksWord(s.peaksPerUnit)} ${s.postsPerUnit === 1 ? "per post" : `per ${s.postsPerUnit} posts`})`;
}

/** The one plain sentence in the views confirmation, with the price. */
export function viewsConfirmSentence(s: Pick<XOutsidePostsStatus, "peaksPerUnit" | "postsPerUnit">): string {
  if (s.peaksPerUnit === null) return X_OUTSIDE_COPY.noPrice;
  const per = s.postsPerUnit === 1 ? "each post" : `every ${s.postsPerUnit} posts`;
  return `It uses ${peaksWord(s.peaksPerUnit)} for ${per} X returns, once per post, 2 days after you post it. Posts are counted across days, so a few posts cost nothing until ${s.postsPerUnit} are reached. Posts that are already older than 7 days are not read.`;
}

/** "60 Peaks for every 10 posts X returns", or null when there is no price. */
export function outsideRateLine(s: Pick<XOutsidePostsStatus, "peaksPerUnit" | "postsPerUnit">): string | null {
  if (s.peaksPerUnit === null) return null;
  return s.postsPerUnit === 1 ? `${peaksWord(s.peaksPerUnit)} for each post X returns.` : `${peaksWord(s.peaksPerUnit)} for every ${s.postsPerUnit} posts X returns.`;
}

/** The one plain sentence in the confirmation, with the price. */
export function outsideConfirmSentence(s: Pick<XOutsidePostsStatus, "peaksPerUnit" | "postsPerUnit">): string {
  const rate = outsideRateLine(s);
  return rate ? `It uses ${rate} ${s.postsPerUnit > 1 ? `Posts are counted across days, so a read that returns few posts costs nothing until ${s.postsPerUnit} are reached. ` : ""}X charges for every post it returns, including the ones you post with Peakhour.` : X_OUTSIDE_COPY.noPrice;
}
