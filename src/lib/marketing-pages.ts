/**
 * Server-side client for the Pages Manager render API (peakhour-api
 * /v1/marketing/pages — MP-2a). Fetches published marketing pages as
 * content-as-data blocks for the `[...slug]` catch-all renderer.
 *
 * Cached with a revalidate window + tags so a CMS publish can push a fresh
 * render via revalidateTag("mkt-pages") / revalidateTag(`mkt-page:${slug}`)
 * (MP-3). The (site) layout forces dynamic rendering for the CSP nonce, so the
 * *page* is SSR'd per request; this fetch's data cache is the ISR-equivalent.
 */

import { cache } from "react";
import { CMS_READ_TIMEOUT_MS } from "@/lib/server-read-timeout";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";
const REVALIDATE_SECONDS = 300;

// ── Block content model (mirrors mkt_pages.zod.ts / the API projection) ──────
export interface HeroBlock {
  type: "hero";
  eyebrow?: string;
  headline: string;
  accent?: string;
  lede?: string;
  ctaLabel?: string;
  ctaHref?: string;
  imageUrl?: string;
  imageAlt?: string;
}
export interface PainPointsBlock {
  type: "pain_points";
  heading: string;
  intro?: string;
  items: { title: string; body: string }[];
}
export interface PillarOutcomesBlock {
  type: "pillar_outcomes";
  heading: string;
  items: { pillar: string; outcome: string }[];
}
export interface LearnsWithYouBlock {
  type: "learns_with_you";
  heading: string;
  body?: string;
  timeline: { when: string; what: string }[];
  footnote?: string;
}
export interface FeatureGridBlock {
  type: "feature_grid";
  heading: string;
  features: { title: string; description: string }[];
}
export interface CtaBlock {
  type: "cta";
  headline: string;
  accent?: string;
  body?: string;
  ctaLabel?: string;
  ctaHref?: string;
}
export interface CrossLinksBlock {
  type: "cross_links";
  heading: string;
  intro?: string;
  links: { label: string; href: string }[];
}
export interface RichTextBlock {
  type: "rich_text";
  heading?: string;
  html: string;
}
export interface FaqBlock {
  type: "faq";
  heading?: string;
  items: { question: string; answer: string }[];
}
export interface MediaBlock {
  type: "media";
  imageUrl: string;
  alt: string;
  caption?: string;
}

export type PageBlock =
  | HeroBlock
  | PainPointsBlock
  | PillarOutcomesBlock
  | LearnsWithYouBlock
  | FeatureGridBlock
  | CtaBlock
  | CrossLinksBlock
  | RichTextBlock
  | FaqBlock
  | MediaBlock;

export interface MarketingPageSeo {
  title: string;
  description: string;
  ogImageUrl?: string;
  canonicalPath?: string;
  schemaType?: "web_page" | "article" | "faq_page";
  noindex?: boolean;
}

export interface MarketingPage {
  slug: string;
  locale: string;
  kind: string;
  taxonomy: { industry?: string; persona?: string; pillar?: string };
  seo: MarketingPageSeo;
  blocks: PageBlock[];
  translationGroupId?: string;
  publishedAt?: string;
  updatedAt?: string;
}

export interface MarketingSitemapEntry {
  slug: string;
  locale: string;
  updatedAt?: string;
}

/** Append the visitor host so the API resolves the right business (it calls us
 *  server-side, so it can't see the host otherwise) — and so this fetch's data
 *  cache is partitioned per host. */
function withHost(url: string, host?: string): string {
  if (!host) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}host=${encodeURIComponent(host)}`;
}

/**
 * Whether the API can be asked about this path. ★Only what can never be a stored
 * slug safely is refused: nothing, a control character, a "." or ".." segment (URL
 * normalising would turn it into a different API path), or an absurd length. The
 * API matches the stored slug exactly, and a row saved before the validator
 * existed may hold capitals, "_" or ".", so no stricter pattern may answer 404 here.
 */
export function isAskableSlug(slug: string): boolean {
  if (slug.length === 0 || slug.length > 512) return false;
  if (/[\u0000-\u001f\u007f]/.test(slug)) return false;
  return !slug.split("/").some((segment) => segment === "." || segment === "..");
}

/** API answers meaning "there is no such page". Every other failure is a failed read:
 *  ★a proxy's 400 or 414 must not turn a published page into a 404. */
const NO_SUCH_PAGE = [404, 410];

/**
 * Fetch a published page by slug (path may be multi-segment) + locale, for the
 * given visitor `host`. Returns null when unconfigured, for a path the API cannot be
 * asked about, or when the API says there is no such page — the caller renders notFound().
 *
 * ★THROWS when the read failed (timeout, network, 5xx, 403, 408, 429, a body that
 * is not a page). Until 2026-12-31 those were null too, so an API blip answered a
 * real 404 for a published page and a search engine dropped it. A 5xx is retried.
 *
 * ★`cache()`: generateMetadata and the page both ask, and share one read (Next
 * stops sharing a fetch once it carries a `signal`).
 */
export const getMarketingPage = cache(async function getMarketingPage(
  slug: string,
  locale = "en",
  host?: string,
): Promise<MarketingPage | null> {
  if (!API_URL || !isAskableSlug(slug)) return null;
  // Encode each path segment (keeps "/" separators, but escapes ? # & etc. so a
  // slug segment can't inject into the API query string).
  const encodedSlug = slug.split("/").map(encodeURIComponent).join("/");
  const res = await fetch(
    withHost(
      `${API_URL}/v1/marketing/pages/${encodedSlug}?locale=${encodeURIComponent(locale)}`,
      host,
    ),
    {
      next: {
        revalidate: REVALIDATE_SECONDS,
        tags: ["mkt-pages", `mkt-page:${slug}`],
      },
      signal: AbortSignal.timeout(CMS_READ_TIMEOUT_MS),
    },
  );
  if (NO_SUCH_PAGE.includes(res.status)) return null;
  if (!res.ok) throw new Error(`marketing page ${res.status}`);
  const json = (await res.json()) as { ok?: boolean; data?: MarketingPage };
  if (!json.ok || !json.data) throw new Error("marketing page malformed response");
  return json.data;
});

/**
 * Published pages for the sitemap (for the given visitor `host`); [] when
 * unconfigured. ★THROWS when the read failed: an empty sitemap tells a search
 * engine every page is gone (2026-12-31).
 */
export async function getMarketingSitemapEntries(
  host?: string,
): Promise<MarketingSitemapEntry[]> {
  if (!API_URL) return [];
  const res = await fetch(withHost(`${API_URL}/v1/marketing/pages`, host), {
    next: { revalidate: REVALIDATE_SECONDS, tags: ["mkt-pages"] },
    signal: AbortSignal.timeout(CMS_READ_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`marketing sitemap ${res.status}`);
  const json = (await res.json()) as { ok?: boolean; data?: { pages?: MarketingSitemapEntry[] } };
  if (!json.ok || !json.data?.pages) throw new Error("marketing sitemap malformed response");
  return json.data.pages;
}
