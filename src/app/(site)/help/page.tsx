import Link from "next/link";
import { headers } from "next/headers";
import { DaylightShell } from "@/components/marketing/seo/shell";
import { ConceptRoot } from "@/components/concept/root";
import { HelpSearch } from "@/components/concept/help-search";
import { helpTopics } from "@/content/pages/help";
import { getPublicCatalog } from "@/lib/catalog";
import { findBundleTier, formatPeaks, getPricing, marketingTrialDays, resolveCountry } from "@/lib/pricing";
import { pageMeta } from "@/lib/seo/metadata";
import { approvedTrialSentence, hasTrial, trialStart } from "@/lib/trial-copy";
import { SITE } from "@/lib/utils";

export const metadata = pageMeta("help");

/**
 * /help: the Help Centre, from the concept artifact. The trial sentence and the Peaks allowance are the catalog's (as on
 * the home page): no trial, no promise; no price row, no number. /help/data-retention is a separate route.
 */
export default async function HelpPage({ searchParams }: { searchParams: Promise<{ country?: string | string[] }> }) {
  const country = resolveCountry((await searchParams).country, (await headers()).get("x-vercel-ip-country"));
  const [catalog, trialDays, pricing] = await Promise.all([getPublicCatalog(), marketingTrialDays(), getPricing(country)]);
  const mode = catalog?.platform?.signupMode;
  const when = trialStart(mode, mode ? trialDays : null);
  const suite = findBundleTier(pricing, "suite");
  const topics = helpTopics({
    trialSentence: hasTrial(trialDays) && when === "on_approval" ? approvedTrialSentence(trialDays) : hasTrial(trialDays) && when === "now" ? `Your first business starts with a ${trialDays}-day free trial.` : null,
    peaksIncluded: typeof suite?.peaksIncluded === "number" ? formatPeaks(suite.peaksIncluded) : null,
  });

  return (
    <DaylightShell>
      <ConceptRoot>
        <section className="phero">
          <div className="wrap">
            <p className="kick">Help Centre</p>
            <h1 style={{ marginTop: 18, fontSize: "clamp(44px,6vw,88px)" }}>How can we help?</h1>
            <HelpSearch topics={topics} />
            <div className="band" id="contact" style={{ padding: "64px 0 0" }}>
              <h2>Talk to a person.</h2>
              <p className="lede">
                Write to{" "}
                <a href={`mailto:${SITE.contactGeneral}`} style={{ textDecoration: "underline" }}>
                  {SITE.contactGeneral}
                </a>{" "}
                or use the{" "}
                <Link href="/contact" style={{ textDecoration: "underline" }}>
                  contact page
                </Link>
                .
              </p>
            </div>
          </div>
        </section>
      </ConceptRoot>
    </DaylightShell>
  );
}
