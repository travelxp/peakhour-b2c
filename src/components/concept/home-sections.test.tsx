import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HOME_MODULES } from "@/content/pages/home";
import { PILLARS } from "./img";
import { TeamSection } from "./home-sections";

// Feedback 2026-12-28: the five product names read as small labels under their taglines. The name is the block's heading.
describe("home: Meet the team", () => {
  const html = renderToStaticMarkup(<TeamSection modules={HOME_MODULES} />);

  it("heads each of the five blocks with the pillar's name alone, in order", () => {
    expect([...html.matchAll(/<h3[^>]*>(.*?)<\/h3>/g)].map((m) => m[1])).toEqual(PILLARS.map((p) => p.name));
  });

  it("puts the tagline under the name, as text", () => {
    for (const p of PILLARS) {
      const block = html.slice(html.indexOf(`id="m-${p.key}"`)).split("</article>")[0];
      expect(block, p.key).toMatch(/<h3>.*<\/h3>.*<p class="say">[^<]+<\/p>/);
    }
  });
});
