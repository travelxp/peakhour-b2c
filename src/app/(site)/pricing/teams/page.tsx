import { headers } from "next/headers";
import { KitBand, KitHero, KitRelated } from "@/components/concept/kit";
import { ConceptRoot } from "@/components/concept/root";
import Link from "next/link";
import { Check } from "lucide-react";
import { Header } from "@/components/shared/header";
import { Footer } from "@/components/shared/footer";
import { getPricing, findBundleTier, agencyCardPrice, formatPeaks, suiteTrialDays } from "@/lib/pricing";
import { getPublicCatalog, signupCta } from "@/lib/catalog";
import { pageMeta } from "@/lib/seo/metadata";
import { pathFor } from "@/lib/seo/resolve";
import { Breadcrumbs } from "@/components/marketing/seo/breadcrumbs";

export const metadata = pageMeta("pricing.teams");

function countryFrom(header: string | null): string {
  return header && /^[A-Za-z]{2}$/.test(header) ? header.toUpperCase() : "DEFAULT";
}

const AGENCY_FEATURES = [
  "Everything in Peakhour Suite, fully unlocked",
  "One unit = one client business",
  "Central billing across every client",
  "Priority support & onboarding",
];

const ENTERPRISE_FEATURES = [
  "Everything in Agency",
  "SLAs & uptime guarantees",
  "Dedicated success manager",
  "Security review & DPA",
];

/**
 * /pricing/teams — Agency & Enterprise. These are account-level bundle plans
 * (not a pillar tier), so they live here rather than in any pillar's table.
 * Price + Peaks allowance are read live from the catalog when the bundle is
 * publicly listed (`findBundleTier`), with a sensible fallback otherwise; the
 * holistic feature story is static marketing copy.
 */
export default async function TeamsPricingPage() {
  const h = await headers();
  const country = countryFrom(h.get("x-vercel-ip-country"));
  const [pricing, catalog] = await Promise.all([
    getPricing(country),
    getPublicCatalog(),
  ]);
  const signupMode = catalog?.platform?.signupMode ?? "open";
  const openSignup = signupMode === "open";
  const cta = signupCta(signupMode, suiteTrialDays(pricing));

  const suite = findBundleTier(pricing, "suite");
  const agency = findBundleTier(pricing, "agency");
  const enterprise = findBundleTier(pricing, "enterprise");

  // Agency is sold quarterly and yearly, never monthly (D5): the card quotes
  // the year (`agencyCardPrice`), and with no Agency row says it is priced at
  // checkout instead of the invented "$299/month" it used to fall back to.
  const agencyPrice = agencyCardPrice(agency);
  const agencyPeaks =
    typeof agency?.peaksIncluded === "number"
      ? formatPeaks(agency.peaksIncluded)
      : "250,000";
  const enterprisePeaks =
    typeof enterprise?.peaksIncluded === "number"
      ? formatPeaks(enterprise.peaksIncluded)
      : "1,000,000";

  return (
    <div className="flex min-h-screen supports-[min-height:100dvh]:min-h-dvh flex-col">
      <Header />

      <ConceptRoot>
        <KitHero
          crumbs={
            <Breadcrumbs
              crumbs={[
                { label: "Home", href: pathFor("home") },
                { label: "Pricing", href: pathFor("pricing") },
                { label: "Agency & Enterprise", href: pathFor("pricing.teams") },
              ]}
            />
          }
          kicker="For teams & partners"
          h1="One account for many client businesses."
          lede="Agency and Enterprise give each client business every module, with volume Peaks and central billing."
          /* This page sold the top of a ladder whose middle rung it never mentioned. Peakhour Suite sits directly below
             Agency, so a visitor who does not need many businesses was shown the Agency price as the entry point. Naming
             the rung below turns a price list into a ladder. Only when the catalog sells it: this file degrades through
             `findBundleTier` everywhere else, and an unconditional paragraph names a plan that does not exist on an
             environment that has not run migration 258, and links to an `#suite` anchor the hub does not render there. */
          note={
            suite ? (
              <p>
                Running one business? <Link href="/pricing#suite">Peakhour Suite</Link> covers everything Peakhour does for one business, at a
                fraction of this price. These two are for running many.
              </p>
            ) : undefined
          }
        />

        <section aria-label="Plans" className="band kit-band">
          <div className="wrap">
            <div className="kit-two">
              {/* Agency */}
              <div className="kit-plan kit-plan-hi">
                <span className="chip pk">For agencies</span>
                <h2 className="kit-box-h">Agency</h2>
                <div className="kit-price">
                  <span>{agencyPrice ? agencyPrice.price : "Priced at checkout"}</span>
                  {agencyPrice?.list && <s>{agencyPrice.list}</s>}
                </div>
                {agencyPrice && <p className="kit-plan-d">{agencyPrice.per}</p>}
                {/* The campaign behind the struck-through price: its own name beside its percent, as the Suite badge says it. */}
                {agencyPrice?.offer && <p className="kit-plan-off">{agencyPrice.offer}</p>}
                {agencyPrice?.ends && <p className="kit-plan-d">{agencyPrice.ends}</p>}
                <p className="kit-plan-d">Every product, for one business — one unit per client. Add units as your roster grows.</p>
                <ul role="list" className="kit-bul">
                  <li>
                    <Check aria-hidden strokeWidth={2.5} />
                    <span>
                      <strong className="kit-strong">{agencyPeaks}</strong> Peaks / month per unit
                    </span>
                  </li>
                  {AGENCY_FEATURES.map((f) => (
                    <li key={f}>
                      <Check aria-hidden strokeWidth={2.5} />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                {!cta.disabled && (
                  <Link href={cta.href} className="btn pk">
                    {openSignup ? "Start an Agency plan" : cta.label}
                  </Link>
                )}
              </div>

              {/* Enterprise */}
              <div className="kit-plan">
                <span className="chip">Custom</span>
                <h2 className="kit-box-h">Enterprise</h2>
                <div className="kit-price">
                  <span>Let&rsquo;s talk</span>
                  <small>custom terms</small>
                </div>
                <p className="kit-plan-d">Everything in Agency, plus the security, scale and support a large organization needs.</p>
                <ul role="list" className="kit-bul">
                  <li>
                    <Check aria-hidden strokeWidth={2.5} />
                    <span>
                      <strong className="kit-strong">{enterprisePeaks}+</strong> Peaks / month, custom
                    </span>
                  </li>
                  {ENTERPRISE_FEATURES.map((f) => (
                    <li key={f}>
                      <Check aria-hidden strokeWidth={2.5} />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <Link href="/contact" className="btn ln">
                  Talk to sales
                </Link>
              </div>
            </div>

            <p className="kit-foot kit-after">
              Not sure which plan fits? <Link href="/contact">Write to us</Link> and we&rsquo;ll size it to your client roster.
            </p>
          </div>
        </section>

        <KitBand id="related" title="Keep reading" tone="tint">
          <KitRelated
            links={[
              { label: "Peakhour pricing", href: pathFor("pricing"), note: "Peakhour Suite for a single business." },
              { label: "Peaks, what pays for the AI work", href: pathFor("peaks"), note: "Volume Peaks and top-ups explained." },
              { label: "How Peakhour works", href: pathFor("how.it.works"), note: "What every module does for each client." },
            ]}
          />
        </KitBand>
      </ConceptRoot>

      <Footer />
    </div>
  );
}
