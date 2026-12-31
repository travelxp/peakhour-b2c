import { getMarketingSitemapEntries } from "@/lib/marketing-pages";
import { SITE } from "@/lib/utils";
import { isGateOn, isListedThroughGate } from "./gate";
import { isIndexableDeployment } from "./indexable";
import { PAGE_APPROVALS } from "./approvals";
import { PAGES } from "./pages";
import { isPublishable } from "./publish";
import { pathFor } from "./resolve";
import { hreflangCluster } from "./hreflang";
import { DEFAULT_LOCALE, type Locale, type PageRecord } from "./types";

/*
 * The sitemap, built from the registry alone (SEO-6). A page is listed when `isPublishable` says so
 * (published, indexable, a published locale, its capabilities satisfied), and, with the coming-soon gate
 * on, only when the gate lets its path through. There is no second list: lastmod is the page's
 * `lastReviewedAt`, and CMS pages (Pages Manager) keep their own group.
 *
 * /sitemap.xml is the INDEX; each named sitemap is /sitemaps/<name>.xml. Next's `generateSitemaps` emits
 * /sitemap/<id>.xml and no index, so these are two route handlers over this module.
 *
 * Two honest cases, as before:
 *  - A deployment that is not Production lists nothing: robots.txt there says Disallow: /.
 *  - With COMING_SOON=true only what the gate lets through is listed ("/" is the teaser itself), and CMS
 *    pages are left out: the gate answers them with the teaser, which is not those pages.
 */

export const SITEMAP_NAMES = ["core", "shopify", "features", "integrations", "cms"] as const;
export type SitemapName = (typeof SITEMAP_NAMES)[number];

/** `alternates` is the hreflang cluster (self, every published variant, x-default), set only when a page has a published non-English variant. */
export type SitemapEntry = { url: string; lastModified?: string; alternates?: Record<string, string> };

type Env = Record<string, string | undefined>;

/** Which named sitemap a registry page belongs to: its family, with the Shopify surface first. */
export function sitemapNameFor(page: Pick<PageRecord, "family" | "scope" | "surface">): Exclude<SitemapName, "cms"> {
  if (page.scope === "shopify" || page.surface === "shopify" || page.family.startsWith("shopify")) return "shopify";
  if (page.family === "feature") return "features";
  if (page.family === "integration") return "integrations";
  return "core";
}

/** An ISO timestamp, or undefined for a value that is not a date: one bad row must not take the whole sitemap down. */
function iso(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function base(): string {
  return SITE.url.replace(/\/$/, "");
}

/** The absolute URL of a named sitemap. */
export function sitemapUrl(name: SitemapName): string {
  return `${base()}/sitemaps/${name}.xml`;
}

/** The entries of one named sitemap, in registry order. Empty off Production. */
export async function sitemapEntries(name: SitemapName, env: Env = process.env): Promise<SitemapEntry[]> {
  if (!isIndexableDeployment(env)) return [];
  const gated = isGateOn(env);

  if (name === "cms") {
    if (gated) return [];
    // The PLATFORM site's sitemap (SITE.url): no visitor-host forwarding. A per-tenant sitemap is a follow-up for
    // when b2c serves customer custom domains. ★Throws if the read failed, so /sitemaps/cms.xml answers 5xx.
    return (await getMarketingSitemapEntries()).map((e) => {
      const lastModified = iso(e.updatedAt);
      return { url: `${base()}/${e.slug}`, ...(lastModified ? { lastModified } : {}) };
    });
  }

  return PAGES.flatMap((page) => {
    if (sitemapNameFor(page) !== name) return [];
    if (!isPublishable(page, DEFAULT_LOCALE, PAGE_APPROVALS, env)) return [];
    if (gated && !isListedThroughGate(page.path)) return [];
    const lastModified = iso(page.lastReviewedAt);
    const urlOf = (locale: Locale) => {
      const path = pathFor(page.pageId, locale);
      return path === "/" ? `${base()}/` : `${base()}${path}`;
    };
    const english: SitemapEntry = { url: urlOf(DEFAULT_LOCALE), ...(lastModified ? { lastModified } : {}) };
    // Published non-English variants are listed too, each with the same hreflang cluster pageMeta emits on the
    // page (SEO-4). None is published today, so this adds nothing. With the gate on none is listed: a locale
    // path is never one the gate lets through.
    const alternates = gated ? undefined : hreflangCluster(page, urlOf);
    if (!alternates) return [english];
    return Object.entries(alternates)
      .filter(([hreflang]) => hreflang !== "x-default")
      .map(([, url]) => ({ url, ...(lastModified ? { lastModified } : {}), alternates }));
  });
}

/** How long the index waits to learn whether the CMS has pages. It only decides whether to
 *  list cms.xml. 5 s leaves room for an API cold start. */
const CMS_LISTING_TIMEOUT_MS = 5_000;

/** Whether cms.xml is listed. ★A slow or failed read keeps it listed (the file answers for itself). */
async function listsCms(env: Env): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(true), CMS_LISTING_TIMEOUT_MS);
  });
  try {
    return await Promise.race([sitemapEntries("cms", env).then((entries) => entries.length > 0), tooSlow]);
  } catch (err) {
    console.warn("[sitemap] CMS pages could not be read", err);
    return true;
  } finally {
    clearTimeout(timer);
  }
}

/** The names the index lists: the non-empty ones, so a crawler is never sent to an empty file. */
export async function sitemapIndexNames(env: Env = process.env): Promise<SitemapName[]> {
  const listed = await Promise.all(
    SITEMAP_NAMES.map(async (name) =>
      name === "cms" ? listsCms(env) : (await sitemapEntries(name, env)).length > 0,
    ),
  );
  return SITEMAP_NAMES.filter((_, i) => listed[i]);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function renderUrlset(entries: readonly SitemapEntry[]): string {
  const alt = (e: SitemapEntry) =>
    Object.entries(e.alternates ?? {})
      .map(([hreflang, href]) => `<xhtml:link rel="alternate" hreflang="${esc(hreflang)}" href="${esc(href)}"/>`)
      .join("");
  const rows = entries.map((e) => `<url><loc>${esc(e.url)}</loc>${e.lastModified ? `<lastmod>${e.lastModified}</lastmod>` : ""}${alt(e)}</url>`);
  // The xhtml namespace is declared only when a link uses it, so today (English only) the output is unchanged.
  const xhtml = entries.some((e) => e.alternates) ? ` xmlns:xhtml="http://www.w3.org/1999/xhtml"` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${xhtml}>${rows.join("")}</urlset>\n`;
}

export function renderIndex(names: readonly SitemapName[]): string {
  const rows = names.map((n) => `<sitemap><loc>${esc(sitemapUrl(n))}</loc></sitemap>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.join("")}</sitemapindex>\n`;
}
