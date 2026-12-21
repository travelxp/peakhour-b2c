import type { MediaItem } from "@/lib/api/media";

// Kept local: importing studio-flow / studio-shortlist drags the Studio bundle into Drive.
const STUDIO_HOME = "/dashboard/studio";
const ceilToFive = (peaks: number): number => (peaks <= 0 ? 0 : Math.max(5, Math.ceil(peaks / 5) * 5));

/**
 * The file panel's three doors out of Drive (Console prototype, Drive file detail): Use in a post, Make variations, Download. Free of React so a test reads exactly
 * what each one does. Nothing here spends anything: "Make variations" opens Studio's plan with this photo as the reference, and Studio quotes the price and asks first.
 */

/** The rate-card row a plan that holds a reference photo bills per preview (api `creative/studio/constants.ts`, USE_CASE.reference). */
export const VARIATION_USE_CASE = "creative.image_reference";
/** How many previews a plan starts with (the Make page's middle choice, api DEFAULT_PREVIEW_COUNT). */
export const VARIATION_PREVIEWS = 4;

/** A post can carry a picture or a video that has a public link; a document or a font cannot go in a post. */
export function canUseInPost(item: Pick<MediaItem, "kind">): boolean {
  return item.kind === "image" || item.kind === "video";
}

/** A Private file has no public link, and a post needs one: the button says so instead of leading to a dead end. */
export function useInPostBlocked(item: Pick<MediaItem, "kind" | "visibility" | "publicUrl">): boolean {
  return canUseInPost(item) && (item.visibility === "private" || !item.publicUrl);
}

/** Create, with this file already on the post. The label names the file in "Started from ...". */
export function useInPostHref(item: Pick<MediaItem, "name" | "publicUrl">): string | null {
  if (!item.publicUrl) return null;
  const q = new URLSearchParams({ photo: item.publicUrl, label: item.name });
  return `/dashboard/content/create?${q.toString()}`;
}

/** Studio's Make page, "Start from scratch", with this photo as the reference. Pictures only: a reference is a photo. */
export function makeVariationsHref(item: Pick<MediaItem, "id" | "name" | "kind">): string | null {
  if (item.kind !== "image") return null;
  const q = new URLSearchParams({ start: "scratch", reference: item.id, referenceName: item.name });
  return `${STUDIO_HOME}?${q.toString()}`;
}

/** What the button says at most: the previews a plan starts with at the reference row's price, rounded UP to the next 5. Undefined while the price is not known. */
export function variationsCeiling(perPreview: number | undefined): number | undefined {
  if (perPreview === undefined || !(perPreview > 0)) return undefined;
  return ceilToFive(perPreview * VARIATION_PREVIEWS);
}
