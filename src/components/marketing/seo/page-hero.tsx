import type { ReactNode } from "react";
import { KitHero } from "@/components/concept/kit";
import { Breadcrumbs } from "./breadcrumbs";
import type { Crumb, Cta } from "./content-types";

/**
 * The first screen. The H1 is the page's only one; the paragraph right under it is the DIRECT ANSWER (Bible
 * 11.1), the first substantive text on the page and the sentence an answer engine should be able to lift whole.
 * With an `art` slot it is two columns from 900px and stacks on a phone; without one it is a single column, never a
 * grid with an empty half. A thin wrapper over the concept kit's KitHero, so every template shares one hero.
 */
export function PageHero({
  crumbs,
  eyebrow,
  h1,
  directAnswer,
  primaryCta,
  secondaryCta,
  art,
}: {
  crumbs: Crumb[];
  eyebrow: string;
  h1: string;
  directAnswer: string;
  primaryCta: Cta;
  secondaryCta?: Cta;
  art?: ReactNode;
}) {
  return (
    <KitHero
      crumbs={<Breadcrumbs crumbs={crumbs} />}
      kicker={eyebrow}
      h1={h1}
      lede={directAnswer}
      primary={primaryCta}
      secondary={secondaryCta}
      art={art}
    />
  );
}
