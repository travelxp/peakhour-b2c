import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import * as fx from "@/app/(site)/seo-kit/fixtures";
import { FASHION_APPAREL } from "@/content/pages/industry-fashion-apparel";
import { getPage } from "@/lib/seo/pages";
import { IndustryPage, IntegrationPage, PlatformPage, SolutionPage } from "./templates";

const cases: [string, string][] = [
  ["SolutionPage", renderToStaticMarkup(<SolutionPage page={fx.SOLUTION_PAGE} content={fx.SOLUTION} />)],
  ["IndustryPage", renderToStaticMarkup(<IndustryPage page={fx.INDUSTRY_PAGE} content={fx.INDUSTRY} />)],
  ["IndustryPage (fashion)", renderToStaticMarkup(<IndustryPage page={getPage("industries.fashion.apparel")} content={FASHION_APPAREL} />)],
  ["PlatformPage", renderToStaticMarkup(<PlatformPage page={fx.PLATFORM_PAGE} content={fx.PLATFORM} />)],
  ["IntegrationPage", renderToStaticMarkup(<IntegrationPage page={fx.INTEGRATION_PAGE} content={fx.INTEGRATION} />)],
];

describe.each(cases)("%s on the concept kit", (_name, html) => {
  it("has exactly one h1", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it("never skips a heading level", () => {
    const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
    levels.forEach((l, i) => {
      if (i > 0) expect(l - levels[i - 1]).toBeLessThanOrEqual(1);
    });
  });

  it("uses kit classes and no Tailwind utilities in the body bands", () => {
    expect(html).toContain("kit-band");
    const bands = [...html.matchAll(/<section id="(?!faq|related)[^"]*"[^>]*class="band[^"]*kit-band[^"]*"[\s\S]*?<\/section>/g)].map((m) => m[0]);
    expect(bands.length).toBeGreaterThan(1);
    // The proof figure holds the shared sample-store SVG art (ProductTile), which keeps its own utilities.
    for (const b of bands) expect(b.replace(/<figure[\s\S]*?<\/figure>/g, "")).not.toMatch(/class="[^"]*\b(grid|gap-\d|p-5|rounded-\[|text-\[15px\]|max-w-)/);
  });

  it("only links to safe targets", () => {
    for (const m of html.matchAll(/href="([^"]*)"/g)) expect(m[1]).not.toMatch(/^\s*(javascript|data|vbscript):/i);
  });
});
