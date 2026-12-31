import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Header } from "@/components/shared/header";
import { Footer } from "@/components/shared/footer";
import { PageBlocks, hasHeroBlock } from "@/components/marketing/page-blocks";
import {
  getMarketingPage,
  type MarketingPage,
  type FaqBlock,
} from "@/lib/marketing-pages";
import { SITE } from "@/lib/utils";
import { safeJsonLd } from "@/lib/json-ld";

/**
 * Catch-all renderer for CMS-authored marketing pages (Pages Manager, MP-2b).
 *
 * A REQUIRED catch-all (`[...slug]`, one-or-more segments) so it never collides
 * with the homepage (`/`) or the explicit spine routes (`/commerce`, `/pricing`,
 * …) — Next resolves explicit segments before this. Any remaining path is
 * looked up in mkt_pages via the render API; a miss → notFound() (real 404).
 * English-only today (locale fixed to "en").
 */

const LOCALE = "en";

function slugFromParams(slug: string[]): string {
  return slug.join("/");
}

/**
 * The page for this visit, read once. ★Keyed on the request's headers object, not
 * React `cache()` alone: when a read throws, Next renders a second time to build
 * the error response, with a fresh React cache. One visit then read the API twice,
 * waited twice on a hanging one, and counted as two failures in a row, which holds
 * every CMS page (`lib/failure-hold`; seen on a real build, 2026-12-31).
 *
 * The host is forwarded so the API resolves the right business (it calls us
 * server-side and can't see it otherwise). Lowercased to dedupe the per-host
 * cache across case variants; the API's normalizeHost is the single authority for
 * the rest (www/port).
 */
const visits = new WeakMap<Headers, Map<string, Promise<MarketingPage | null>>>();

async function pageForVisit(path: string): Promise<MarketingPage | null> {
  const h = await headers();
  const reads = visits.get(h) ?? new Map<string, Promise<MarketingPage | null>>();
  visits.set(h, reads);
  let read = reads.get(path);
  if (!read) {
    read = getMarketingPage(path, LOCALE, h.get("host")?.toLowerCase() ?? undefined);
    reads.set(path, read);
  }
  return read;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const path = slugFromParams(slug);
  const page = await pageForVisit(path);
  if (!page) return {}; // notFound() runs in the component

  const canonicalPath = page.seo.canonicalPath ?? `/${path}`;
  return {
    title: page.seo.title,
    description: page.seo.description,
    alternates: { canonical: canonicalPath },
    robots: page.seo.noindex ? { index: false, follow: true } : undefined,
    openGraph: {
      type: "website",
      siteName: SITE.name,
      title: page.seo.title,
      description: page.seo.description,
      url: canonicalPath,
      locale: LOCALE,
      ...(page.seo.ogImageUrl ? { images: [{ url: page.seo.ogImageUrl }] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: page.seo.title,
      description: page.seo.description,
    },
  };
}

/** Build JSON-LD for the page — WebPage/Article, plus FAQPage from faq blocks. */
function jsonLd(page: MarketingPage, url: string): Record<string, unknown>[] {
  const graphs: Record<string, unknown>[] = [];
  const base = {
    "@context": "https://schema.org",
    name: page.seo.title,
    description: page.seo.description,
    url,
  };
  if (page.seo.schemaType === "article") {
    graphs.push({ ...base, "@type": "Article", headline: page.seo.title });
  } else {
    graphs.push({ ...base, "@type": "WebPage" });
  }

  const faqBlocks = page.blocks.filter((b): b is FaqBlock => b.type === "faq");
  const faqItems = faqBlocks.flatMap((b) => b.items);
  if (faqItems.length > 0) {
    graphs.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqItems.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    });
  }
  return graphs;
}

export default async function MarketingCatchAll({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const path = slugFromParams(slug);
  const page = await pageForVisit(path);
  if (!page) notFound();

  const url = `${SITE.url.replace(/\/$/, "")}/${path}`;

  return (
    <div className="flex min-h-screen supports-[min-height:100dvh]:min-h-dvh flex-col">
      <Header />
      {jsonLd(page, url).map((graph, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(graph) }}
        />
      ))}
      <main>
        {/* Guarantee exactly one h1: a hero block renders it; if the page has
            none (e.g. a rich_text-only article), supply a visually-hidden h1. */}
        {!hasHeroBlock(page.blocks) && <h1 className="sr-only">{page.seo.title}</h1>}
        <PageBlocks blocks={page.blocks} />
      </main>
      <Footer />
    </div>
  );
}
