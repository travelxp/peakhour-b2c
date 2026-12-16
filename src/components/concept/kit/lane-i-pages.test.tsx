import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { ComparisonPage, GuidePage } from "@/components/marketing/seo/templates";
import { buildComparisonContent } from "@/content/seo/competitors/build";
import { COMPETITOR_BRIEFS } from "@/content/seo/competitors";
import { COD_GUIDE } from "@/content/pages/guide-whatsapp-cod-confirmation";
import { LaunchPartnerForm } from "@/app/(site)/launch-partner/launch-partner-form";
import { AboutView } from "@/content/pages/about-view";
import { getPage } from "@/lib/seo/pages";
import { PublicNotFoundBody } from "@/components/marketing/public-not-found";
import { LaunchFooterView, LaunchPerks, LaunchSteps, LaunchTopBarView } from "@/components/marketing/launch/launch-chrome";
import type { Translate } from "@/i18n/types";
import { createTranslator } from "next-intl";
import en from "../../../../messages/en.json";

vi.mock("@/lib/marketing-pages", () => ({ getMarketingSitemapEntries: async () => [] }));

/*
 * Lane I: the compare pages, guides, about and the small pages render on the concept kit: one h1, headings that never skip a
 * level, links that are safe, and no Tailwind token bridge (`kx`) left on the page.
 */

const tr = (namespace: string) => createTranslator({ locale: "en", messages: en, namespace: namespace as never }) as Translate;

function outline(html: string): number[] {
  return [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
}

/** The draft ribbon is the shared fixed banner (its own component, not a page body), so the Tailwind scan leaves it out. */
const body = (html: string) => html.replace(/<div role="note"[\s\S]*?<\/div>/, "");

function expectKitPage(html: string, label: string) {
  const levels = outline(html);
  expect(levels.filter((l) => l === 1), `${label}: one h1`).toHaveLength(1);
  for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], `${label}: heading skip in ${levels.join("")}`).toBeLessThanOrEqual(1);
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  for (const h of hrefs) expect(h, label).not.toMatch(/^\s*(javascript|data|vbscript):/i);
  expect(html, label).not.toMatch(/class="[^"]*\bkx\b/);
}

describe("ComparisonPage", () => {
  for (const brief of COMPETITOR_BRIEFS) {
    it(`${brief.slug}: kit markup, one h1, ordered headings`, () => {
      const page = getPage(brief.pageId);
      const html = renderToStaticMarkup(<ComparisonPage page={page} content={buildComparisonContent(brief)} />);
      expectKitPage(html, brief.slug);
      expect(html).toContain('<section id="pricing"');
      expect(html).toContain("kit-table");
      expect(body(html)).not.toMatch(/class="[^"]*\b(grid|rounded-\[|px-2\.5|text-muted-foreground)\b/);
    });
  }
});

describe("GuidePage", () => {
  const html = renderToStaticMarkup(<GuidePage page={getPage("shopify.guides.whatsapp.cod.confirmation")} content={COD_GUIDE} />);
  it("keeps the contents anchors, section ids and sources", () => {
    expectKitPage(html, "guide");
    expect(html).toContain('aria-label="In this guide"');
    for (const s of COD_GUIDE.sections) {
      expect(html).toContain(`href="#guide-${s.id}"`);
      expect(html).toContain(`id="guide-${s.id}"`);
    }
    for (const s of COD_GUIDE.sources) expect(html).toContain(`href="${s.href}"`);
    expect(html).toContain("application/ld+json");
  });
  it("prints no replacement character and renders a source note", () => {
    expect(html).not.toContain("\uFFFD");
    const withNote = COD_GUIDE.sources.find((x) => x.note)!;
    expect(withNote).toBeTruthy();
    expect(html).toContain("\u00B7 " + withNote.note!.replace(/'/g, "&#x27;"));
  });
  it("uses no Tailwind utilities", () => {
    expect(body(html)).not.toMatch(/class="[^"]*\b(grid|mx-auto|max-w-6xl|py-12|text-foreground)\b/);
  });
});

describe("AboutView", () => {
  it("is on the kit, with mailto and registry links", () => {
    const html = renderToStaticMarkup(<AboutView page={getPage("about")} />);
    expectKitPage(html, "about");
    expect(html).toContain("mailto:");
    expect(body(html)).not.toMatch(/class="[^"]*\b(grid|rounded-|text-muted-foreground)\b/);
  });
});

describe("the small pages", () => {
  const wrap = (el: ReactElement) => renderToStaticMarkup(el);
  it("the 404 has one h1 and no kx", () => {
    const html = wrap(<PublicNotFoundBody t={tr("NotFound")} />);
    expectKitPage(html, "404");
    expect(html).toContain('class="cx kit-nf"');
  });
  it("the launch chrome is kit markup with the same links", () => {
    const html = wrap(
      <>
        <LaunchTopBarView back t={tr("Launch")} commonT={tr("Common")} />
        <LaunchPerks />
        <LaunchSteps />
        <LaunchFooterView footerT={tr("Footer")} t={tr("Launch")} />
      </>,
    );
    for (const h of ["/auth", "/privacy-policy", "/terms", "/cookie-policy", "/data-deletion"]) expect(html).toContain(`href="${h}"`);
    expect(html).not.toMatch(/class="[^"]*\b(flex|grid|gap-\d|py-\d|text-muted-foreground)\b/);
    expect(html).toContain("kit-lsteps");
  });
});

describe("the comparison table and the forms", () => {
  it("prints each pricing source label, and 'No source yet' for a row without one", () => {
    const brief = COMPETITOR_BRIEFS[0];
    const content = buildComparisonContent(brief);
    const withSource = content.pricing.rows.find((r) => r.source);
    const html = renderToStaticMarkup(<ComparisonPage page={getPage(brief.pageId)} content={content} />);
    if (withSource) expect(html).toContain(withSource.source!.label.replace(/&/g, "&amp;"));
    const none = { ...content, pricing: { ...content.pricing, rows: [{ vendor: "V", plan: "P", price: "1" }] } };
    expect(renderToStaticMarkup(<ComparisonPage page={getPage(brief.pageId)} content={none} />)).toContain("No source yet");
  });
  it("the launch-partner form has labelled fields, a required email and one submit", () => {
    const html = renderToStaticMarkup(<LaunchPartnerForm />);
    expect(html).toMatch(/<label for="lp-email">Work email<\/label>/);
    expect(html).toMatch(/<input id="lp-email"[^>]*required/);
    expect(html).toContain('<label for="lp-context">');
    expect(html).toContain('<textarea id="lp-context"');
    expect(html.match(/type="submit"/g)).toHaveLength(1);
  });
  it("the contact page lists the three inboxes as mailto links", async () => {
    vi.doMock("@/components/shared/header", () => ({ Header: () => null }));
    vi.doMock("@/components/shared/footer", () => ({ Footer: () => null }));
    const { default: Contact } = await import("@/app/(site)/contact/page");
    const html = renderToStaticMarkup(<Contact />);
    for (const e of ["hello@peakhour.ai", "support@peakhour.ai", "privacy@peakhour.ai"]) expect(html).toContain(`href="mailto:${e}"`);
    expect(html).toContain("kit-flex");
    expectKitPage(html, "contact");
  });
});
