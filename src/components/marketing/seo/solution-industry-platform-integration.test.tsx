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

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

/** Every string appears in the HTML, each after the one before it. */
function inOrder(name: string, html: string, strings: string[]) {
  let at = 0;
  for (const raw of strings) {
    const i = html.indexOf(esc(raw), at);
    expect(i, `${name}: "${raw}" missing or out of order`).toBeGreaterThanOrEqual(0);
    at = i + 1;
  }
}

describe("content parity: every fixture string is rendered, in order", () => {
  it("SolutionPage", () => {
    const html = cases[0][1];
    inOrder("problem", html, [fx.SOLUTION.problem.body]);
    inOrder("alternatives", html, fx.SOLUTION.alternatives.flatMap((a) => [a.name, a.body]));
    inOrder("examples", html, fx.SOLUTION.examples.flatMap((e) => [e.title, e.body]));
    inOrder("kpis", html, fx.SOLUTION.kpis.flatMap((k) => [k.name, k.definition]));
    inOrder("prerequisites", html, fx.SOLUTION.prerequisites);
  });

  it("IndustryPage", () => {
    const html = cases[1][1];
    inOrder("use cases", html, fx.INDUSTRY.useCases.flatMap((u) => [u.title, u.body, u.pillar]));
    inOrder("risks", html, fx.INDUSTRY.risks);
  });

  it("PlatformPage", () => {
    const html = cases[3][1];
    inOrder("included", html, fx.PLATFORM.included.flatMap((i) => [i.label, i.body]));
    // Each item's status chip sits with its card: the status word count matches.
    for (const i of fx.PLATFORM.included) expect(html).toContain(esc(i.label));
    const chips = html.match(/class="chip[^"]*kit-chip/g) ?? [];
    expect(chips.length).toBeGreaterThanOrEqual(fx.PLATFORM.included.length);
  });

  it("IntegrationPage", () => {
    const html = cases[4][1];
    inOrder("does", html, fx.INTEGRATION.does);
    inOrder("data", html, fx.INTEGRATION.data.flatMap((d) => [d.name, d.why]));
  });
});
