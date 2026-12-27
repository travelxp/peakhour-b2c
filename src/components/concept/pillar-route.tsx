import { notFound } from "next/navigation";
import { DaylightShell } from "@/components/marketing/seo/shell";
import { DraftRibbon } from "@/components/marketing/seo/draft-ribbon";
import { withCatalogCta } from "@/components/marketing/seo/hub-route";
import type { HubContent } from "@/components/marketing/seo/content-types";
import { getPublicCatalog, publicMarketingIntegrations } from "@/lib/catalog";
import { badgedComingSoonKeys } from "@/lib/pillar-channels";
import { getPage } from "@/lib/seo/pages";
import { canOpen } from "@/lib/seo/publish";
import type { PillarConcept } from "./pillar-keys";
import { ConceptPillarPage, type CatalogView } from "./pillar-page";

/**
 * One pillar route (/commerce ...): 404 unless publishable (or a draft previewed off Production), then the concept pillar
 * page in the Daylight shell. The connectors strip reads the live catalog, so a connector the catalog marks coming soon says so.
 */
export async function PillarRoute({ pageId, hub, concept }: { pageId: string; hub: HubContent; concept: PillarConcept }) {
  const page = getPage(pageId);
  if (!canOpen(page)) notFound();
  const [catalog, withCta] = await Promise.all([getPublicCatalog(), withCatalogCta(page)]);
  const published = catalog ? publicMarketingIntegrations(catalog.integrations) : [];
  const view: CatalogView = {
    known: published.length > 0,
    published: new Set(published.map((i) => i.key)),
    badged: new Set(badgedComingSoonKeys({ published, all: catalog?.integrations ?? [] })),
  };
  return (
    <DaylightShell>
      <DraftRibbon page={page} />
      <ConceptPillarPage page={withCta} hub={hub} concept={concept} catalog={view} />
    </DaylightShell>
  );
}
