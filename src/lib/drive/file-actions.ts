import type { MediaItem } from "@/lib/api/media";
import { PREVIEW_COUNTS } from "@/lib/api/creative-studio";
import { PRIVATE_NEEDS_PUBLIC } from "@/lib/drive/fit";

// Kept local: importing studio-flow / studio-shortlist drags the Studio bundle into Drive.
const STUDIO_HOME = "/dashboard/studio";
const ceilToFive = (peaks: number): number => (peaks <= 0 ? 0 : Math.max(5, Math.ceil(peaks / 5) * 5));

/**
 * The file panel's three doors out of Drive (Console prototype, Drive file detail): Use in a post, Make variations, Download. Free of React so a test reads exactly
 * what each one does. Nothing here spends anything: "Make variations" opens Studio's plan with this photo as the reference, and Studio quotes the price and asks first.
 */

/** The rate-card row a plan that holds a reference photo bills per preview (api `creative/studio/constants.ts`, USE_CASE.reference). */
export const VARIATION_USE_CASE = "creative.image_reference";
/** The most previews one press can make: the largest count Studio's Make page offers (read, not copied, so the ceiling follows Studio). */
export const VARIATION_PREVIEWS = Math.max(...PREVIEW_COUNTS);

/** A post takes a picture. (A video is not seeded into Create: its rules and poster need the upload path, so a video has no Use in a post here.) */
export function canUseInPost(item: Pick<MediaItem, "kind">): boolean {
  return item.kind === "image";
}

/** The channels Create starts a post for; a verdict for any other (a listing, an ad placement) says nothing about a post. */
const POST_CHANNELS = ["instagram", "facebook", "linkedin", "x"] as const;

export const NO_PUBLIC_LINK = "This file has no public link yet. Open it from Drive, or try again in a moment.";
export const DOES_NOT_FIT = "This picture doesn't fit a post on any connected channel";

export type UseInPost = { ok: true; href: string; channel: string | null; note?: string } | { ok: false; note: string };

/**
 * Whether, and where, the file can start a post. A post needs a public link (a Private file says so; a published file without one says its own reason), and the file runs through the
 * same fit verdicts the picker uses (`channelFit`, the api's): the post starts for the first channel the file fits, one that needs a check says why, and a picture no checked channel takes is
 * refused with the api's reason. A file not checked yet starts the post as before, for whatever channel Create picks.
 */
export function useInPost(item: Pick<MediaItem, "name" | "kind" | "visibility" | "publicUrl" | "channelFit">): UseInPost {
  if (!canUseInPost(item)) return { ok: false, note: "Only a picture can start a post." };
  if (item.visibility === "private") return { ok: false, note: PRIVATE_NEEDS_PUBLIC };
  if (!item.publicUrl) return { ok: false, note: NO_PUBLIC_LINK };
  const verdicts = (item.channelFit ?? []).filter((e) => (POST_CHANNELS as readonly string[]).includes(e.channel));
  const good = verdicts.find((e) => e.fit === "good");
  const possible = verdicts.find((e) => e.fit === "possible");
  const poor = verdicts.find((e) => e.fit === "poor");
  if (verdicts.length > 0 && !good && !possible) return { ok: false, note: poor?.reason ? `${DOES_NOT_FIT}: ${poor.reason}` : `${DOES_NOT_FIT}.` };
  const pick = good ?? possible;
  const q = new URLSearchParams({ photo: item.publicUrl, label: item.name });
  if (pick) q.set("channel", pick.channel);
  return { ok: true, href: `/dashboard/content/create?${q.toString()}`, channel: pick?.channel ?? null, ...(!good && pick?.reason ? { note: pick.reason } : {}) };
}

/** Studio's Make page, "Start from scratch", with this photo as the reference. Pictures only: a reference is a photo. */
export function makeVariationsHref(item: Pick<MediaItem, "id" | "name" | "kind">): string | null {
  if (item.kind !== "image") return null;
  const q = new URLSearchParams({ start: "scratch", reference: item.id, referenceName: item.name });
  return `${STUDIO_HOME}?${q.toString()}`;
}

/** What the button says at most: the most previews a press can make at the reference row's price, rounded UP to the next 5. Undefined while the price is not known. */
export function variationsCeiling(perPreview: number | undefined): number | undefined {
  if (perPreview === undefined || !(perPreview > 0)) return undefined;
  return ceilToFive(perPreview * VARIATION_PREVIEWS);
}
