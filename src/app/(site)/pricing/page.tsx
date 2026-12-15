import { headers } from "next/headers";
import Link from "next/link";
import { ConceptRoot } from "@/components/concept/root";
import { ConceptFaq } from "@/components/concept/faq";
import { ConceptPriceCard } from "@/components/concept/price-card";
import { JsonLd } from "@/components/marketing/seo/json-ld";
import { DaylightShell } from "@/components/marketing/seo/shell";
import { getPublicCatalog, publicMarketingIntegrations, type PlatformSignupMode } from "@/lib/catalog";
import { badgedComingSoonKeys } from "@/lib/pillar-channels";
import { signupDoor } from "@/lib/signup-door";
import { ChannelsStrip } from "@/components/marketing/pricing/channels-strip";
import { ContextualLinks } from "@/components/marketing/seo/contextual-links";
import { findBundleTier, formatPeaks, getPricing, hasCountryOverride, resolveCountry, suiteTrialDays, withCountry } from "@/lib/pricing";
import { suiteModuleSlugs } from "@/lib/pricing-catalog";
import { breadcrumbListLd, faqPageLd } from "@/lib/seo/structured-data";
import { pageMeta } from "@/lib/seo/metadata";
import { pathFor } from "@/lib/seo/resolve";
import { trialFaq, type TrialStart } from "@/lib/trial-copy";

export const metadata = pageMeta("pricing");

/** "How it starts": the artifact's three steps, said for the door the catalog has open. No trial, no steps. */
function startSteps(when: TrialStart, mode: PlatformSignupMode | undefined, days: number) {
  if (when === "none") return null;
  if (when === "now") {
    return {
      title: `Free for ${days} days. No card.`,
      steps: [
        { h: "Sign up", p: "Tell us your email and your store or website." },
        { h: "Connect your tools", p: "Add your store and the channels you use." },
        { h: "Use everything free", p: `${days} days, every module, no card.` },
      ],
    };
  }
  return {
    title: `Free for ${days} days once you’re approved. No card.`,
    steps: [
      { h: mode === "invite_only" ? "Request an invite" : "Join the waitlist", p: "Tell us your email and your store or website." },
      { h: "Get approved", p: "We’ll let you in as soon as there’s room." },
      { h: "Use everything free", p: `${days} days, every module, no card.` },
    ],
  };
}

/**
 * /pricing, in the concept design. One catalog (billing plan D19): Peakhour Suite for a business; Agency and Enterprise
 * for teams (their own page). There is no free tier and no per-module plan. Prices, currency (?country=), the Peaks
 * allowance, the module list and the trial all come from the live pricing API and catalog, through the same helpers
 * the home page runs; without a Suite row the page names no price and no trial.
 */
export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ country?: string | string[] }>;
}) {
  const h = await headers();
  // ONE RESOLUTION, SHARED WITH / AND /shopify: a chosen country (?country=XX), else the edge geo header.
  const query = (await searchParams).country;
  const country = resolveCountry(query, h.get("x-vercel-ip-country"));
  const carried = hasCountryOverride(query) ? country : null;
  const peaksHref = withCountry(pathFor("peaks"), carried);
  const teamsHref = withCountry(pathFor("pricing.teams"), carried);
  const [pricing, catalog] = await Promise.all([getPricing(country), getPublicCatalog()]);

  const knownMode = catalog?.platform?.signupMode;
  const trialDays = suiteTrialDays(pricing);
  // Fail closed: an unreadable catalog promises no trial anywhere (button, notes, steps).
  const { cta, openSignup, when } = signupDoor(knownMode, trialDays);
  const published = catalog ? publicMarketingIntegrations(catalog.integrations) : [];
  const comingSoonKeys = badgedComingSoonKeys({ published, all: catalog?.integrations ?? [] });
  const suite = findBundleTier(pricing, "suite") ?? null;
  const peaks = typeof suite?.peaksIncluded === "number" ? formatPeaks(suite.peaksIncluded) : null;
  const start = startSteps(when, knownMode, trialDays ?? 0);

  const heroLede = `Every Peakhour product${peaks ? `, ${peaks} Peaks a month` : ""}${
    when === "now" ? `, and ${trialDays} days free` : when === "on_approval" ? `, and ${trialDays} days free once you’re approved` : ""
  }.`;

  const faqs = [
    {
      q: "What do I get for one price?",
      a: "Peakhour Suite is one plan and one price for everything Peakhour does: Commerce, Content, Growth, Support and Presence, with one login and one Peaks wallet. A module or channel that is still in beta or coming soon says so on the card above. New modules are included as they ship.",
    },
    {
      q: "Which prices will I see?",
      a: "Prices are shown in your local currency, detected from your location, and charged that way at checkout. The line under the price says which region it is for and whether tax is included, and you can pick another region there.",
    },
    {
      q: "What’s the difference between monthly and yearly?",
      a: "Same plan. Yearly is billed once a year at a lower price, shown under the monthly price when your region has one.",
    },
    trialFaq(trialDays, knownMode),
    {
      q: "What are Peaks?",
      a: `Peaks are one shared wallet across everything in Peakhour Suite. The plan includes ${peaks ? `${peaks} a month` : "a monthly allowance"} and you can top up any time.`,
      link: { href: peaksHref, label: "How Peaks work" },
    },
    {
      q: "Can I use it inside Shopify?",
      a: "Install the Shopify app and the assistant, Smart Rails, COD confirmation, catalogue fixes and more run inside your Shopify admin; the rest of Peakhour is in your peakhour.ai dashboard. Buy Peakhour Suite inside the Shopify admin and Shopify bills you; buy it on peakhour.ai and you’re billed here. You don’t need Shopify to use the rest.",
    },
  ];

  return (
    <DaylightShell>
      <JsonLd data={breadcrumbListLd([{ label: "Home", href: pathFor("home") }, { label: "Pricing", href: pathFor("pricing") }])} />
      <JsonLd data={faqPageLd(faqs)} />
      <ConceptRoot>
        <section className="phx" style={{ textAlign: "center" }} aria-labelledby="pricing-h">
          <div className="wrap">
            <p className="kick" style={{ justifyContent: "center" }}>
              Pricing
            </p>
            <h1 id="pricing-h" style={{ maxWidth: 1000, margin: "18px auto 0" }}>
              One team. One price. <span className="y">Everything included.</span>
            </h1>
            <p className="lede" style={{ margin: "20px auto 0" }}>
              {heroLede}
            </p>
            <div style={{ textAlign: "left", maxWidth: 1080, margin: "0 auto" }}>
              <h2 className="sr-only">The Peakhour Suite plan</h2>
              <ConceptPriceCard
                tier={suite}
                includedSlugs={suiteModuleSlugs(pricing)}
                cta={cta}
                openSignup={openSignup}
                trialWhen={when}
                country={country}
                scopeAction="/pricing"
              />
            </div>
          </div>
        </section>

        {start && (
          <section className="band" aria-labelledby="starts-h">
            <div className="wrap">
              <p className="kick">How it starts</p>
              <h2 id="starts-h" style={{ marginTop: 16 }}>
                {start.title}
              </h2>
              <div className="st3">
                {start.steps.map((s, i) => (
                  <div key={s.h}>
                    <b>{i + 1}</b>
                    <h3>{s.h}</h3>
                    <p>{s.p}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="band ink" aria-labelledby="many-h">
          <div className="wrap many">
            <div>
              <p className="kick">More than one brand?</p>
              <h2 id="many-h" style={{ marginTop: 16 }}>
                Running many businesses?
              </h2>
              <p className="lede">
                One login for all of them, each with its own store, voice and team. Agency and Enterprise give each client business every module,
                with volume Peaks and central billing.
              </p>
            </div>
            <div className="cta">
              <Link className="btn pk" href={teamsHref}>
                See Agency and Enterprise plans
              </Link>
              <Link className="btn ln" href={pathFor("contact")}>
                Talk to us
              </Link>
            </div>
          </div>
        </section>

        <section className="band paper" id="channels" aria-labelledby="channels-h">
          <div className="wrap">
            <p className="kick">Where it runs</p>
            <h2 id="channels-h" style={{ marginTop: 16 }}>
              Use Peakhour where you already work.
            </h2>
            <p className="lede">Each card shows what runs in that tool, and whether it is live yet.</p>
            <div style={{ marginTop: 32 }}>
              <ChannelsStrip comingSoonKeys={comingSoonKeys} country={carried} />
            </div>
          </div>
        </section>

        <ConceptFaq kicker="Billing questions" title="Straight answers." faqs={faqs} />

        <section className="band" aria-labelledby="related-h">
          <div className="wrap">
            <h2 id="related-h" style={{ fontSize: 28 }}>
              Keep reading
            </h2>
            <div style={{ marginTop: 20 }}>
              <ContextualLinks
                links={[
                  { label: "Peaks, what pays for the work", href: peaksHref, note: "What Peaks pay for, and how top-ups work." },
                  { label: "Agency and Enterprise plans", href: teamsHref, note: "Many businesses under one account." },
                  { label: "Peakhour for Shopify", href: pathFor("shopify"), note: "Install it and be billed through Shopify." },
                  { label: "How Peakhour works", href: pathFor("how.it.works"), note: "Connect, approve, then let it run." },
                ]}
              />
            </div>
          </div>
        </section>

        <section className="fin2" aria-labelledby="pricing-fin-h">
          <div className="wrap">
            <h2 id="pricing-fin-h">Your next peak hour is already on its way.</h2>
            <div className="jf">
              <p style={{ font: "600 20px var(--hf)", color: "var(--day)" }}>Peakhour Suite</p>
              {when !== "none" && (
                <p className="fine" style={{ marginTop: -6 }}>
                  {when === "now" ? `${trialDays}-day free trial · no card` : `${trialDays} days free once approved · no card`}
                </p>
              )}
              {!cta.disabled && (
                <Link className="btn pk" href={cta.href}>
                  {cta.label}
                </Link>
              )}
              <Link className="btn ln" href="/shopify" style={{ color: "var(--day)", borderColor: "var(--night)" }}>
                On Shopify? Install the app
              </Link>
            </div>
          </div>
        </section>
      </ConceptRoot>
    </DaylightShell>
  );
}
