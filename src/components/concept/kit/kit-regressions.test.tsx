import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ComparisonTable } from "@/components/marketing/seo/comparison-table";
import { FaqSection } from "@/components/marketing/seo/faq-section";

describe("kit regressions", () => {
  it("a sourced comparison cell prints '· seen' with no replacement character", () => {
    const html = renderToStaticMarkup(
      <ComparisonTable
        comparison={{
          lastChecked: "2026-12-01",
          vendors: [{ id: "v", name: "Vendor" }],
          rows: [{ dimension: "D", cells: { v: { value: "yes", source: { href: "https://example.com", label: "Docs" }, observedAt: "2026-11-30" } } }],
        }}
      />,
    );
    expect(html).toContain("· seen");
    expect(html).not.toContain("\uFFFD");
  });

  it("concept.css keeps the .cx element defaults in @layer base so Tailwind utilities win on bare elements", () => {
    const css = readFileSync(new URL("../concept.css", import.meta.url), "utf8");
    const block = css.match(/@layer base\{[\s\S]*?\r?\n\}/)?.[0] ?? "";
    for (const rule of [".cx a{color:inherit}", ".cx h3{", ".cx p{margin:0}"]) {
      expect(block, rule).toContain(rule);
      expect(css.replace(block, ""), rule).not.toContain(rule);
    }
  });

  it("FAQ questions are h3s inside their summary", () => {
    const html = renderToStaticMarkup(<FaqSection faqs={[{ q: "Q?", a: "A." }]} />);
    expect(html).toContain("<summary><h3>Q?</h3></summary>");
  });
});
