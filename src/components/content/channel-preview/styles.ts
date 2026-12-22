/**
 * How each app draws a post, as DATA. The preview component reads one descriptor and never asks which app it is, so a new channel is a new entry here
 * (or nothing: an app with no entry gets `PLAIN`, a plain card). Keys are the channel catalogue's keys.
 */
export interface PreviewStyle {
  /** The line under the account name. */
  sub: "place" | "when-public" | "followers-when" | "handle-when" | "none";
  /** Shape of the first picture: Instagram feed is square, Reels and Threads portrait, link posts wide. */
  aspect: "square" | "portrait" | "wide";
  /** Reels are shown portrait with a play badge when the post carries a video. */
  reelAspect: boolean;
  /** Where the words sit against the picture. */
  textPosition: "before" | "after";
  /** The account name leads the caption, in bold (Instagram). */
  captionName: boolean;
  /** Hashtags are drawn as links. */
  hashtagLinks: boolean;
  /** A link shows as a card under the post. */
  linkCard: boolean;
  /** More than one picture shows "1/3" and dots. */
  carousel: boolean;
  /** A video shows a "Reel" badge with its length. */
  videoBadge: string | null;
  /** Words longer than this are cut into numbered parts (a thread). Null = never. */
  splitAt: number | null;
  /** First comment shown under the post. */
  showFirstComment: boolean;
  /** The app folds the words after this many characters behind "…see more" (LinkedIn, Instagram, Facebook). Null = never. */
  seeMoreAt: number | null;
  /** ...or after this many lines (a post of short lines is folded by the app before its length is reached). Whichever comes first wins. */
  seeMoreLines: number | null;
}

export const PLAIN: PreviewStyle = {
  sub: "none",
  aspect: "wide",
  reelAspect: false,
  textPosition: "before",
  captionName: false,
  hashtagLinks: false,
  linkCard: true,
  carousel: true,
  videoBadge: null,
  splitAt: null,
  showFirstComment: true,
  seeMoreAt: null,
  seeMoreLines: null,
};

export const PREVIEW_STYLES: Readonly<Record<string, PreviewStyle>> = {
  instagram: { ...PLAIN, sub: "place", aspect: "square", reelAspect: true, textPosition: "after", captionName: true, hashtagLinks: true, linkCard: false, videoBadge: "Reel", seeMoreAt: 125, seeMoreLines: 2 },
  facebook: { ...PLAIN, sub: "when-public", aspect: "wide", hashtagLinks: true, videoBadge: "Video", seeMoreAt: 477, seeMoreLines: 5 },
  linkedin: { ...PLAIN, sub: "followers-when", aspect: "wide", hashtagLinks: true, videoBadge: "Video", seeMoreAt: 210, seeMoreLines: 3 },
  x: { ...PLAIN, sub: "handle-when", aspect: "wide", hashtagLinks: true, splitAt: 280, showFirstComment: false, videoBadge: "Video" },
  threads: { ...PLAIN, sub: "handle-when", aspect: "portrait", hashtagLinks: false, splitAt: 500, showFirstComment: false, videoBadge: "Video" },
  tiktok: { ...PLAIN, sub: "handle-when", aspect: "portrait", reelAspect: true, textPosition: "after", hashtagLinks: true, linkCard: false, videoBadge: "Video" },
  youtube: { ...PLAIN, sub: "handle-when", aspect: "wide", textPosition: "after", videoBadge: "Video" },
  google_business: { ...PLAIN, sub: "when-public", aspect: "wide", hashtagLinks: false, carousel: false },
  beehiiv: { ...PLAIN, sub: "none", aspect: "wide", hashtagLinks: false },
  email: { ...PLAIN, sub: "none", aspect: "wide", hashtagLinks: false },
};

/** Keys the api uses for the same app under another name resolve through the catalogue; this only maps what the catalogue calls a key. */
export function styleFor(channelKey: string): PreviewStyle {
  return PREVIEW_STYLES[channelKey] ?? PLAIN;
}
