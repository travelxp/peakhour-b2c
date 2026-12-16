import type { Metadata } from "next";
import "@/components/concept/concept.css";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { Translate } from "@/i18n/types";

/**
 * The 404 for every public URL: an unknown path, an explicit `notFound()` in a
 * server component, and (through the coming-soon gate) a path that matches no
 * route. The dashboard keeps its own `dashboard/not-found.tsx`, so nothing here
 * mentions the dashboard: a public visitor has no account to go to.
 *
 * Daylight, like /shopify, with the shared Header and Footer. The brand mark
 * comes from those two; this page draws no logo of its own. The page names three
 * real places to go and carries no search box, because the site has no search.
 *
 * `robots: noindex` is belt and braces: a 404 status already keeps it out of
 * the index, but the tag also covers a crawler that reads a soft error.
 */
export async function generateNotFoundMetadata(): Promise<Metadata> {
  const t = await getTranslations("NotFound");
  return { title: t("metaTitle"), robots: { index: false, follow: true } };
}

/**
 * The 404's content. It must NOT import the shared Header or Footer: the root `not-found`
 * sits above EVERY route, the dashboard included, and Header carries a client component,
 * so any module on the root's import path puts that code in every route's first load (the
 * bundle budget caught +22KB per dashboard route and +104KB on /dashboard/commerce/knowledge).
 * The version with the header and footer is public-not-found-with-chrome.tsx, used only by
 * [...slug] and the gate's /gate-404.
 */
export async function PublicNotFoundMain() {
  return <PublicNotFoundBody t={await getTranslations("NotFound")} />;
}

/** Sync and prop-driven so the English-text test renders it without a request. */
export function PublicNotFoundBody({ t }: { t: Translate }) {
  // A plain `.cx` main, not ConceptRoot: ConceptRoot carries a client component, which must stay off the root's import path.
  return (
    <main id="main" className="cx kit-nf">
      <div className="wrap kit-mini">
        <p className="kick">{t("eyebrow")}</p>
        <h1>{t("heading")}</h1>
        <p>{t("body")}</p>
        <div className="cta kit-cta">
          <Link href="/" className="btn pk">
            {t("home")}
            <ArrowRight aria-hidden width={16} height={16} />
          </Link>
          <Link href="/shopify" className="btn ln">
            {t("shopify")}
          </Link>
          <Link href="/pricing" className="btn ln">
            {t("pricing")}
          </Link>
        </div>
      </div>
    </main>
  );
}

export async function PublicNotFound() {
  return (
    <div className="theme-daylight flex min-h-screen supports-[min-height:100dvh]:min-h-dvh flex-col">
      <PublicNotFoundMain />
    </div>
  );
}
