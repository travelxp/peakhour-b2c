import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PEAKHOUR_SUMMIT } from "@/content/pages/feature-peakhour-summit";
import { FEATURE_CONTENT } from "@/content/pages/features";
import { comparedWith } from "@/content/seo/competitors/hub";
import { getPage } from "@/lib/seo/pages";
import type { FeatureContent, ShopifyFeatureContent } from "./content-types";
import { FeaturePage, ShopifyFeaturePage } from "./templates";

/** What renderToStaticMarkup does to text. */
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

vi.mock("@/lib/marketing-pages", () => ({ getMarketingSitemapEntries: async () => [] }));

/** Every Shopify feature page's content, by file (shopify.features.<name>.ts; the hub list is not a feature page). */
const SHOPIFY = import.meta.glob<{ CONTENT: ShopifyFeatureContent }>("@/content/pages/shopify.features.*.ts", { eager: true });
const shopifyEntries = Object.entries(SHOPIFY).filter(([, m]) => m.CONTENT && "setupSteps" in m.CONTENT);

type Case = { name: string; html: string };
const cases: Case[] = [
  { name: "feature.peakhour.summit", html: renderToStaticMarkup(<FeaturePage page={getPage("feature.peakhour.summit")} content={PEAKHOUR_SUMMIT as FeatureContent} />) },
  ...Object.entries(FEATURE_CONTENT).map(([id, v]) => ({ name: id, html: renderToStaticMarkup(<FeaturePage page={getPage(id)} content={v.content as FeatureContent} />) })),
  ...shopifyEntries.map(([file, m]) => {
    const id = file.split("/").pop()!.replace(/\.ts$/, "");
    return { name: id, html: renderToStaticMarkup(<ShopifyFeaturePage page={getPage(id)} content={m.CONTENT} />) };
  }),
];

describe("the feature templates on the concept kit", () => {
  it("covers the Shopify feature pages", () => {
    expect(shopifyEntries.length).toBeGreaterThanOrEqual(15);
  });

  for (const c of cases) {
    describe(c.name, () => {
      it("has one h1 and no heading level skipped", () => {
        expect(c.html.match(/<h1[ >]/g)).toHaveLength(1);
        const levels = [...c.html.matchAll(/<h([1-6])[ >]/g)].map((m) => Number(m[1]));
        for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], `h${levels[i - 1]} then h${levels[i]}`).toBeLessThanOrEqual(1);
      });

      it("uses the kit and no Tailwind utility inside the body", () => {
        expect(c.html).toContain("kit-band");
        // The fixed draft ribbon (dev only) and the sample-store product tile (shared art) are shared chrome, not part of the body.
        const body = c.html.replace(/<div[^>]*data-draft-ribbon[\s\S]*?<\/p><\/div>/, "").replace(/ class="grid place-items-center[^"]*"/g, "");
        const classes = [...body.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/));
        const tw = classes.filter((k) => /^(grid|flex|gap-|p[xytblr]?-\d|m[xytblr]?-\d|text-(sm|lg|xl|\[|muted|foreground)|rounded-|border-t|md:|sm:|lg:|bg-card|bg-muted)/.test(k));
        // The hero and chrome of the other templates are not in scope; the two bodies here must be clean.
        expect(tw, tw.join(" ")).toEqual([]);
      });

      it("links only to safe targets", () => {
        for (const m of c.html.matchAll(/href="([^"]*)"/g)) expect(m[1], m[1]).not.toMatch(/^\s*(javascript|data|vbscript):/i);
      });
    });
  }

  describe("content parity", () => {
    for (const [file, m] of shopifyEntries) {
      const id = file.split("/").pop()!.replace(/\.ts$/, "");
      it(`${id}: prints every permission, the global page link and the compared block`, () => {
        const c = m.CONTENT;
        const html = renderToStaticMarkup(<ShopifyFeaturePage page={getPage(id)} content={c} />);
        if (c.permissions.length === 0) expect(c.permissionsNote).toBeTruthy();
        if (c.permissions.length === 0) expect(html).toContain(esc(c.permissionsNote ?? ""));
        for (const p of c.permissions) {
          expect(html, p.name).toContain(esc(p.name));
          expect(html, p.name).toContain(esc(p.why));
        }
        expect(html).toContain(esc(c.globalPage.label));
        expect(html).toMatch(new RegExp(`href="${c.globalPage.href.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}"`));
        const compared = comparedWith(getPage(id));
        if (compared.length > 0) {
          expect(html).toContain('id="compared"');
          for (const item of compared) expect(html).toContain(esc(item.title));
        }
      });
    }

    it("at least one Shopify feature page renders a compared block", () => {
      expect(shopifyEntries.some(([file]) => comparedWith(getPage(file.split("/").pop()!.replace(/\.ts$/, ""))).length > 0)).toBe(true);
    });

    for (const [id, v] of Object.entries(FEATURE_CONTENT)) {
      it(`${id}: prints the pricing note`, () => {
        const content = v.content as FeatureContent;
        const html = renderToStaticMarkup(<FeaturePage page={getPage(id)} content={content} />);
        expect(html).toContain(esc(content.pricingNote));
      });
    }
  });
});
