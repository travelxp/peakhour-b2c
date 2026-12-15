import { notFound } from "next/navigation";
import { ConceptRoot } from "@/components/concept/root";
import { IntegrationsGrid } from "@/components/concept/integrations-grid";
import { hubMetaFor, type HubItem } from "@/components/concept/integrations-data";
import { logoFor } from "@/components/concept/integration-strip";
import { IntegrationBrandIcon } from "@/components/marketing/integration-brand";
import { JsonLd } from "@/components/marketing/seo/json-ld";
import { DaylightShell } from "@/components/marketing/seo/shell";
import { getPublicCatalog, publicMarketingIntegrations } from "@/lib/catalog";
import { STATIC_FALLBACK_INTEGRATIONS } from "@/lib/integrations-fallback";
import { badgedComingSoonKeys } from "@/lib/pillar-channels";
import { pageMeta } from "@/lib/seo/metadata";
import { getPage } from "@/lib/seo/pages";
import { canOpen } from "@/lib/seo/publish";
import { pathFor } from "@/lib/seo/resolve";
import { breadcrumbListLd } from "@/lib/seo/structured-data";

export const metadata = pageMeta("integrations.index");

/** The detail page for a card, only when it exists and can open here. */
function detailHref(pageId: string | undefined): string | null {
  if (!pageId) return null;
  const page = getPage(pageId);
  return page && canOpen(page) ? pathFor(pageId) : null;
}

/**
 * /integrations, in the concept design: the hub only (the per-integration pages keep their own route). The cards and each
 * one's status are the catalog's, through the rule the home strip and /pricing use: a connector the catalog marks soon
 * says "Coming soon" here, whatever the artifact did. With no catalog it falls back to the connectors known to be live.
 */
export default async function IntegrationsPage() {
  if (!canOpen(getPage("integrations.index"))) notFound();

  const catalog = await getPublicCatalog();
  const published = catalog ? publicMarketingIntegrations(catalog.integrations) : [];
  const badged = new Set(badgedComingSoonKeys({ published, all: catalog?.integrations ?? [] }));

  const src = published.length
    ? published.map((i) => ({
        id: i.key,
        name: i.name,
        tagline: i.tagline ?? null,
        status: (badged.has(i.key) || i.status === "coming_soon" ? "soon" : i.status === "beta" ? "beta" : "live") as HubItem["status"],
        icon: <IntegrationBrandIcon groupKey={i.display?.groupKey} integrationKey={i.key} name={i.name} />,
      }))
    : STATIC_FALLBACK_INTEGRATIONS.map((i) => ({
        id: i.key,
        name: i.name,
        tagline: i.description,
        status: "live" as HubItem["status"],
        icon: <i.icon className="h-4 w-4" />,
      }));

  const items: HubItem[] = src.map((s) => {
    const meta = hubMetaFor(s.id);
    return {
      id: s.id,
      name: s.name,
      category: meta?.category ?? null,
      blurb: meta?.blurb ?? s.tagline,
      status: s.status,
      pillars: meta?.pillars ?? [],
      logo: logoFor(s.id),
      href: detailHref(meta?.page),
    };
  });
  const icons = Object.fromEntries(src.map((s) => [s.id, s.icon]));

  return (
    <DaylightShell>
      <JsonLd data={breadcrumbListLd([{ label: "Home", href: pathFor("home") }, { label: "Integrations", href: pathFor("integrations.index") }])} />
      <ConceptRoot>
        <section className="phero" aria-labelledby="integrations-h">
          <div className="wrap">
            <p className="kick">Integrations</p>
            <h1 id="integrations-h" style={{ marginTop: 18, fontSize: "clamp(44px,6vw,88px)", maxWidth: 900 }}>
              Plugs into what you already run.
            </h1>
            <p className="lede">Connect once. Every member of the team can use it.</p>
            <IntegrationsGrid items={items} icons={icons} />
          </div>
        </section>
      </ConceptRoot>
    </DaylightShell>
  );
}
