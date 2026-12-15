import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { COMMERCE } from "@/content/pages/commerce";
import { CONTENT } from "@/content/pages/content";
import { GROWTH } from "@/content/pages/growth";
import { PILLAR_CONCEPTS } from "@/content/pages/pillar-concept";
import { PRESENCE } from "@/content/pages/presence";
import { SUPPORT } from "@/content/pages/support";
import { getPage } from "@/lib/seo/pages";
import type { HubContent } from "@/components/marketing/seo/content-types";
import { ConceptPillarPage, connectorState, type CatalogView } from "./pillar-page";

vi.mock("@/lib/marketing-pages", () => ({ getMarketingSitemapEntries: async () => [] }));

const HUBS: Record<string, HubContent> = { commerce: COMMERCE, content: CONTENT, growth: GROWTH, support: SUPPORT, presence: PRESENCE };
const NO_CATALOG: CatalogView = { known: false, published: new Set(), badged: new Set() };

function render(id: string, catalog: CatalogView = NO_CATALOG): string {
  const page = { ...getPage(id), primaryCta: { label: "Start now", href: "/auth", kind: "trial" as const } };
  return renderToStaticMarkup(
    <ConceptPillarPage page={page} hub={HUBS[id]} concept={PILLAR_CONCEPTS[id as keyof typeof PILLAR_CONCEPTS]} catalog={catalog} />,
  );
}

describe("the five pillar pages", () => {
  for (const id of Object.keys(HUBS)) {
    it(`${id}: one h1, the sample label, the catalog CTA, no retired wording`, () => {
      const html = render(id);
      expect(html.match(/<h1[ >]/g)).toHaveLength(1);
      expect(html).toContain("Sample store and data");
      expect(html).toContain("Start now");
      expect(html).not.toMatch(/AI credits|Free plan|14-day|Get started free|Win back carts|Growth plan|no credit card|in one plan/i);
      // the team ring links every other pillar
      for (const other of Object.keys(HUBS)) if (other !== id) expect(html).toContain(`href="/${other}"`);
    });
  }

  it("Support is Coming soon, with its WhatsApp replies labelled", () => {
    const html = render("support");
    expect(PILLAR_CONCEPTS.support.status).toBe("soon");
    expect(html).toMatch(/kick">Peakhour Support<span class="chip wait">Coming soon/);
    expect(PILLAR_CONCEPTS.support.jobs.map((j) => j.status)).toEqual(["soon", "soon", "live"]);
  });

  it("Presence is Beta, and Search watch is Coming soon", () => {
    expect(PILLAR_CONCEPTS.presence.status).toBe("beta");
    expect(PILLAR_CONCEPTS.presence.jobs.map((j) => j.status)).toEqual(["beta", "live", "soon"]);
    expect(render("presence")).toContain("Search Console · soon");
  });

  it("keeps the hub's limits, FAQ and breadcrumbs (JSON-LD) on the page", () => {
    const html = render("commerce");
    expect(html).toContain("BreadcrumbList");
    expect(html).toContain("FAQPage");
    expect(html).toContain("WooCommerce is coming soon");
    expect(html).toContain("What it does not do");
  });
});

describe("connectorState", () => {
  const live = { key: "instagram", name: "Instagram", logo: "instagram", record: "live" } as const;
  it("badges a record-live connector the catalog marks coming soon", () => {
    expect(connectorState(live, NO_CATALOG)).toBe("live");
    expect(connectorState(live, { ...NO_CATALOG, badged: new Set(["instagram"]) })).toBe("soon");
  });
  it("shows a connector with no record only when the catalog publishes it", () => {
    const tt = { key: "tiktok", name: "TikTok", logo: "tiktok", record: "catalog" } as const;
    expect(connectorState(tt, NO_CATALOG)).toBe("soon");
    expect(connectorState(tt, { known: true, published: new Set(["tiktok"]), badged: new Set() })).toBe("live");
    expect(connectorState(tt, { known: true, published: new Set(["tiktok"]), badged: new Set(["tiktok"]) })).toBe("soon");
  });
  it("never lifts a record-soon connector", () => {
    const li = { key: "linkedin_ads", name: "LinkedIn Ads", logo: "linkedin", record: "soon" } as const;
    expect(connectorState(li, { known: true, published: new Set(["linkedin_ads"]), badged: new Set() })).toBe("soon");
  });
});
