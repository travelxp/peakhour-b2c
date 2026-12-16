import type { ReactNode } from "react";
import { KitBullets, KitFacts, KitListCard } from "@/components/concept/kit";
import { ConceptRoot } from "@/components/concept/root";
import type { PageRecord } from "@/lib/seo/types";
import { ContextualLinks } from "./contextual-links";
import type { BaseContent } from "./content-types";
import { CtaBand } from "./cta-band";
import { DraftRibbon, isDraftPage } from "./draft-ribbon";
import { FaqSection } from "./faq-section";
import { PageHero } from "./page-hero";
import { ProofStrip } from "./proof-strip";
import { Section } from "./section";

/**
 * What every template shares: the draft ribbon, the hero (H1 from the PageRecord, the direct answer from the
 * content), then the template's own sections, then FAQ, related links and the closing band. A template supplies only
 * the middle, in the order Bible section 7 gives its family.
 */
export function Frame({
  page,
  content,
  art,
  heroProof = true,
  kit = false,
  children,
}: {
  page: PageRecord;
  content: BaseContent;
  /** Hero art. Defaults to the content's proof, when it has one. */
  art?: ReactNode;
  heroProof?: boolean;
  /** The body is on the kit (no Tailwind), so the page needs no `kx` token bridge. */
  kit?: boolean;
  children: ReactNode;
}) {
  const heroArt = art ?? (heroProof && content.proof ? <ProofStrip proof={content.proof} /> : undefined);
  return (
    // `kx` keeps the tokens the Tailwind bodies of templates not yet on the kit read; kit-draft keeps the fixed ribbon off the last lines.
    <ConceptRoot className={[kit ? "" : "kx", isDraftPage(page) ? "kit-draft" : ""].filter(Boolean).join(" ") || undefined}>
      <DraftRibbon page={page} />
      <PageHero
        crumbs={content.crumbs}
        eyebrow={content.eyebrow}
        h1={page.h1}
        directAnswer={content.directAnswer}
        primaryCta={page.primaryCta}
        secondaryCta={content.secondaryCta}
        art={heroArt}
      />
      {/* A page whose hero art is not its proof (a facts card) still shows its proof, as a band. */}
      {art && heroProof && content.proof && (
        <Section id="proof" eyebrow="See it" title="What it looks like.">
          <ProofStrip proof={content.proof} className="max-w-3xl" />
        </Section>
      )}
      {children}
      <FaqSection faqs={content.faqs} />
      {content.related.length > 0 && (
        <Section id="related" eyebrow="Related" title="Related pages" tone="muted">
          <ContextualLinks links={content.related} />
        </Section>
      )}
      <CtaBand headline={content.closing.headline} body={content.closing.body} primary={page.primaryCta} secondary={content.secondaryCta} />
    </ConceptRoot>
  );
}

/** A short list of facts, for the hero art of a page with no picture (a comparison, a guide, a hub). */
export const FactsCard = KitFacts;

/** A plain bulleted list in the kit's type. */
export const Bullets = KitBullets;

/** A titled card holding a short list (prerequisites and approval boundaries, risks and use cases). */
export const ListCard = KitListCard;
