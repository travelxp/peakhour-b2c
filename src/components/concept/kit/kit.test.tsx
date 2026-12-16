import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { KitBand, KitCards, KitCompare, KitCrumbs, KitFacts, KitFaq, KitFinal, KitHero, KitRelated, KitSteps, kitCols } from "./index";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const hrefs = (h: string) => [...h.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);

describe("KitHero", () => {
  const h = html(
    <KitHero
      crumbs={<KitCrumbs crumbs={[{ label: "Home", href: "/" }, { label: "Page", href: "/page" }]} />}
      kicker="Kicker"
      h1="The title"
      lede="The answer."
      primary={{ label: "Start", href: "javascript:alert(1)" }}
      secondary={{ label: "More", href: "/more" }}
    />,
  );
  it("has one h1, the lede after it, and a breadcrumb trail ending in the current page", () => {
    expect(h.match(/<h1/g)).toHaveLength(1);
    expect(h.indexOf("<h1")).toBeLessThan(h.indexOf("The answer."));
    expect(h).toContain('aria-current="page"');
  });
  it("never lets an unsafe href through", () => {
    expect(hrefs(h)).not.toContain("javascript:alert(1)");
    expect(hrefs(h)).toContain("#");
  });
  it("is one column without art and two with", () => {
    expect(h).not.toContain("kit-hero-art");
    expect(html(<KitHero kicker="k" h1="t" lede="l" primary={{ label: "a", href: "/" }} art={<i />} />)).toContain("kit-hero-art");
  });
});

describe("KitBand, KitCards, KitSteps, KitFacts", () => {
  it("a band puts its h2 after the hero's h1 and ids the section first", () => {
    const h = html(
      <>
        <KitHero kicker="k" h1="Title" lede="l" primary={{ label: "a", href: "/" }} />
        <KitBand id="x" eyebrow="E" title="Band" tone="tint">
          <KitCards items={[{ title: "One", body: "b", href: "/one" }, { title: "Two", chip: <b>Beta</b> }]} />
        </KitBand>
      </>,
    );
    expect(h.indexOf("<h1")).toBeLessThan(h.indexOf("<h2"));
    expect(h.indexOf("<h2")).toBeLessThan(h.indexOf("<h3"));
    expect(h).toContain('<section id="x"');
    expect(h).toContain("band paper");
  });
  it("cards: a linked card is one link, an unlinked one is plain, an unsafe href is neutralised", () => {
    const h = html(<KitCards items={[{ title: "A", href: "/a" }, { title: "B" }, { title: "C", href: "data:text/html,x" }]} />);
    expect(hrefs(h)).toEqual(["/a", "#"]);
  });
  it("picks columns so no row ends on a lone card", () => {
    expect([kitCols(3), kitCols(6), kitCols(4), kitCols(5), kitCols(2)]).toEqual(["c3", "c3", "c4", "c2", "c2"]);
  });
  it("steps are an ordered list with a role and h3 titles", () => {
    const h = html(<KitSteps steps={[{ title: "a", body: "1" }, { title: "b", body: "2" }, { title: "c", body: "3" }]} />);
    expect(h).toContain('<ol role="list"');
    expect(h.match(/<h3/g)).toHaveLength(3);
    expect(h).toContain("kit-row");
  });
  it("facts are a labelled definition list", () => {
    const h = html(<KitFacts title="Facts" facts={[{ label: "L", value: "V" }]} />);
    expect(h).toContain('aria-label="Facts"');
    expect(h).toContain("<dt>L</dt>");
  });
});

describe("KitCompare, KitFaq, KitFinal, KitRelated", () => {
  it("compare is a captioned table in a labelled, focusable scroll region with row and column headers", () => {
    const h = html(<KitCompare caption="Cap" columns={[{ key: "a", label: "A" }]} rows={[{ header: "Row", cells: { a: "cell" } }]} />);
    expect(h).toContain('role="region"');
    expect(h).toContain('tabindex="0"');
    expect(h).toContain("<caption");
    expect(h).toContain('scope="row"');
    expect(h).toContain('scope="col"');
  });
  it("faq opens the first answer and prints every one", () => {
    const h = html(<KitFaq faqs={[{ q: "Q1", a: "A1" }, { q: "Q2", a: "A2" }]} />);
    expect(h.match(/<details/g)).toHaveLength(2);
    expect(h.match(/<details open/g)).toHaveLength(1);
    expect(h).toContain("A2");
    expect(html(<KitFaq faqs={[]} />)).toBe("");
  });
  it("final has the page's one closing h2 and safe links", () => {
    const h = html(<KitFinal headline="H" body="B" primary={{ label: "Go", href: "/go" }} secondary={{ label: "x", href: "javascript:1" }} />);
    expect(h.match(/<h2/g)).toHaveLength(1);
    expect(hrefs(h)).toEqual(["/go", "#"]);
  });
  it("related cuts at six links", () => {
    const links = Array.from({ length: 8 }, (_, i) => ({ label: `L${i}`, href: `/l${i}` }));
    expect(hrefs(html(<KitRelated links={links} />))).toHaveLength(6);
    expect(html(<KitRelated links={[]} />)).toBe("");
  });
});
