/**
 * Every video on the site, in one place. A page names a video by key (`<SiteVideo name="launch-film" />`); it never
 * carries a Gumlet id, title or poster of its own. To add or swap a video, edit this file in a PR.
 * Gumlet asset ids are public (they sit in the page's iframe URL), so they are not env vars.
 * If non-developers need to manage videos, move this list behind the CMS/catalog API with the same shape.
 */
export type SiteVideoEntry = {
  /** Gumlet asset id (the last part of https://gumlet.tv/watch/<id>). */
  gumletId: string;
  /** The iframe title and the play button's accessible name. */
  title: string;
  /** Label on the play button, e.g. "Play the 2-minute film". */
  playLabel: string;
  /** Poster file under public/concept/img. Shown first; the player loads only on click. */
  poster: string;
  /** Alt text for the poster ("" when the surrounding text already says it). */
  posterAlt: string;
};

export const SITE_VIDEOS = {
  "launch-film": {
    gumletId: "6b20ee5c88a003d73a6ed571",
    title: "Peakhour launch film",
    playLabel: "Play the 2-minute film",
    poster: "film-poster.jpg",
    posterAlt: "",
  },
} as const satisfies Record<string, SiteVideoEntry>;

export type SiteVideoKey = keyof typeof SITE_VIDEOS;

export const GUMLET_ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;

export function gumletEmbedUrl(id: string): string | null {
  if (!GUMLET_ID_PATTERN.test(id)) return null;
  return `https://play.gumlet.io/embed/${id}?autoplay=true&loop=false&background=false&disable_player_controls=false`;
}
