import Link from "next/link";
import { notFound } from "next/navigation";
import { ConceptFaq } from "@/components/concept/faq";
import { ConceptRoot } from "@/components/concept/root";
import { IntegrationsGrid } from "@/components/concept/integrations-grid";
import { backedStatus, hubMetaFor, type HubItem, type HubStatus } from "@/components/concept/integrations-data";
import { logoFor } from "@/components/concept/integration-strip";
import { IntegrationBrandIcon } from "@/components/marketing/integration-brand";
import { ContextualLinks } from "@/components/marketing/seo/contextual-links";
import { JsonLd } from "@/components/marketing/seo/json-ld";
import { DaylightShell } from "@/components/marketing/seo/shell";
import { integrationsDirectory } from "@/content/pages/seo9-directories";
import { evidenceOf } from "@/content/pages/shared";
import { getPublicCatalog, publicMarketingIntegrations } from "@/lib/catalog";
import { STATIC_FALLBACK_INTEGRATIONS } from "@/lib/integrations-fallback";
import { badgedComingSoonKeys } from "@/lib/pillar-channels";
import { pageMeta } from "@/lib/seo/metadata";
import { getPage } from "@/lib/seo/pages";
import { canOpen } from "@/lib/seo/publish";
import { pathFor } from "@/lib/seo/resolve";
import { breadcrumbListLd, faqPageLd } from "@/lib/seo/structured-data";

export const metadata = pageMeta("integrations.index");

/** The detail page for a card, only when it exists and can open here. */
function detailHref(pageId: string | undefined): string | null {
  if (!pageId) return null;
  const page = getPage(pageId);
  return page && canOpen(page) ? pathFor(pageId) : null;
}

/** What the capability record says about a connector (as the old directory showed), or undefined when it has none. */
function evidenceStatus(id: string | undefined): string | undefined {
  return id ? evidenceOf(id).status : undefined;
}

/**
 * /integrations, in the concept design: the hub only (the per-integration pages keep their own route). The cards are the
 * catalog's; each card's status is the catalog's, capped by the capability record behind it (`backedStatus`), through the
 * rule the home strip and /pricing use for "soon". With no catalog the hub lists only the connectors whose records back
 * them and takes their status from the record: nothing is called live on the strength of a fallback list alone.
 * The directory's FAQ, related links, closing and structured data stay.
 */
export default async function IntegrationsPage() {
  const record = getPage("integrations.index");
  if (!canOpen(record)) notFound();
  const dir = integrationsDirectory();

  const catalog = await getPublicCatalog();
  const published = catalog ? publicMarketingIntegrations(catalog.integrations) : [];
  const badged = new Set(badgedComingSoonKeys({ published, all: catalog?.integrations ?? [] }));

  const src = published.length
    ? published.map((i) => {
        const meta = hubMetaFor(i.key);
        const catalogStatus: HubStatus = badged.has(i.key) || i.status === "coming_soon" ? "soon" : i.status === "beta" ? "beta" : "live";
        return {
          id: i.key,
          name: i.name,
          tagline: i.tagline ?? null,
          status: backedStatus(catalogStatus, evidenceStatus(meta?.evidence)),
          icon: <IntegrationBrandIcon groupKey={i.display?.groupKey} integrationKey={i.key} name={i.name} />,
        };
      })
    : STATIC_FALLBACK_INTEGRATIONS.flatMap((i) => {
        const ev = evidenceStatus(hubMetaFor(i.key)?.evidence);
        // No catalog: only what a capability record backs, at the status the record gives. No record, no card.
        if (!ev) return [];
        return [
          {
            id: i.key,
            name: i.name,
            tagline: i.description,
            status: backedStatus("live", ev),
            icon: <i.icon className="h-4 w-4" />,
          },
        ];
      });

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
      <JsonLd data={breadcrumbListLd(dir.crumbs)} />
      <JsonLd data={faqPageLd(dir.faqs)} />
      <ConceptRoot>
        <section className="phero" aria-labelledby="integrations-h">
          <div className="wrap">
            <p className="kick">Integrations</p>
            <h1 id="integrations-h" style={{ marginTop: 18, fontSize: "clamp(44px,6vw,88px)", maxWidth: 900 }}>
              Plugs into what you already run.
            </h1>
            <p className="lede">Connect once. Every member of the team can use it. {dir.directAnswer}</p>
            <IntegrationsGrid items={items} icons={icons} />
          </div>
        </section>

        <ConceptFaq kicker="FAQ" title="Common questions" faqs={dir.faqs} />

        <section className="band paper" aria-labelledby="int-related-h">
          <div className="wrap">
            <h2 id="int-related-h" style={{ fontSize: 28 }}>
              Related pages
            </h2>
            <div style={{ marginTop: 20 }}>
              <ContextualLinks links={dir.related} />
            </div>
          </div>
        </section>

        <section className="fin2" aria-labelledby="int-fin-h">
          <div className="wrap">
            <h2 id="int-fin-h">{dir.closing.headline}</h2>
            <div className="jf">
              <p style={{ font: "600 20px var(--hf)", color: "var(--day)" }}>{dir.closing.body}</p>
              <Link className="btn pk" href={record.primaryCta.href}>
                {record.primaryCta.label}
              </Link>
              {dir.secondaryCta && (
                <Link className="btn ln" href={dir.secondaryCta.href} style={{ color: "var(--day)", borderColor: "var(--night)" }}>
                  {dir.secondaryCta.label}
                </Link>
              )}
            </div>
          </div>
        </section>
      </ConceptRoot>
    </DaylightShell>
  );
}
