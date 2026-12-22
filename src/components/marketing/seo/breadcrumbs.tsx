import { KitCrumbs } from "@/components/concept/kit";
import type { Crumb } from "./content-types";
import { breadcrumbListLd } from "@/lib/seo/structured-data";
import { JsonLd } from "./json-ld";

/**
 * Semantic breadcrumb trail, and its BreadcrumbList JSON-LD from the SAME `crumbs`: one source feeds both, so the markup
 * can never differ from what is drawn (Bible 9.3). The last crumb is the current page.
 */
export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  // The home page has no trail; a one-crumb trail is only the page's own name.
  if (crumbs.length < 2) return null;
  return (
    <>
      <JsonLd data={breadcrumbListLd(crumbs)} />
      <KitCrumbs crumbs={crumbs} />
    </>
  );
}
