/**
 * The pure rules behind the redesigned Website pages (Console redesign, lane L8). No React, so they are unit tested.
 */

/** Where Peakhour's own web pages are published (never "your website"). */
export const WEB_PAGES_HOST = "pages.peakhour.ai";

/** The address a web page is published at. */
export function webPageAddress(slug: string): string {
  return `${WEB_PAGES_HOST}/${slug.replace(/^\/+/, "")}`;
}

export interface CountedIn {
  label: string;
  /** Null when the order is the store's own and has no page to go to. */
  href: string | null;
}

/**
 * Which page owns the orders from a traffic source (rule E6: each order has ONE owner: paid click, then organic tagged link, then store).
 * Google Analytics names the source; this maps it to the page that counts it.
 */
export function countedIn(channel: string): CountedIn {
  const c = channel.toLowerCase();
  if (/organic search/.test(c)) return { label: "Google search", href: "/dashboard/website/search" };
  if (/paid|cross-network|display/.test(c)) return { label: "Growth", href: "/dashboard/growth/working" };
  if (/social|email|video/.test(c)) return { label: "Content", href: "/dashboard/content/results" };
  return { label: "Store", href: null };
}

/** A friendly name for a Google Analytics channel group. */
export function sourceLabel(channel: string): string {
  const c = channel.toLowerCase();
  if (/organic search/.test(c)) return "Google search";
  if (/organic social/.test(c)) return "Your posts";
  if (/^email/.test(c)) return "Your newsletter";
  if (/paid/.test(c)) return "Ads (paid clicks)";
  if (/^direct/.test(c)) return "Typed your address";
  if (/referral/.test(c)) return "Other websites";
  return channel;
}

/** Click rate as a percentage of times shown. Null when nothing was shown (never 0%). */
export function clickRatePct(clicks: number, impressions: number): number | null {
  if (!Number.isFinite(clicks) || !Number.isFinite(impressions) || impressions <= 0) return null;
  return (clicks / impressions) * 100;
}

/** "synced today, 6:10 am" style words from a last-sync time; empty when never synced. */
export function syncedWords(lastSyncAt: string | undefined, format: (iso: string) => string): string {
  if (!lastSyncAt || Number.isNaN(Date.parse(lastSyncAt))) return "";
  return `synced ${format(lastSyncAt)}`;
}

/** The count a Web pages chip shows, and the one-line banner copy. */
export const WEB_PAGES_BANNER = `Where these pages live: ${WEB_PAGES_HOST}/<slug>, one address per page. They are not published on your own website yet.`;
