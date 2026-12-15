import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { DaylightShell } from "@/components/marketing/seo/shell";
import { ContextualLinks } from "@/components/marketing/seo/contextual-links";
import { withCatalogCta } from "@/components/marketing/seo/hub-route";
import { IntegrationBrandIcon } from "@/components/marketing/integration-brand";
import { ConceptRoot } from "@/components/concept/root";
import { ConceptFaq } from "@/components/concept/faq";
import { SiteVideo } from "@/components/concept/site-video";
import { HomeInbox } from "@/components/concept/home-inbox";
import { HomeStage } from "@/components/concept/home-stage";
import { HomeTogether } from "@/components/concept/home-together";
import { IntegrationStrip, type StripItem } from "@/components/concept/integration-strip";
import { ConceptPriceCard } from "@/components/concept/price-card";
import { PocketSection, ProblemSection, ShopifyTeaser, SquadLinks, TeamSection } from "@/components/concept/home-sections";
import { HOME_MODULES, homeContent } from "@/content/pages/home";
import { getPublicCatalog, publicMarketingIntegrations, signupCta, type PlatformSignupMode } from "@/lib/catalog";
import { STATIC_FALLBACK_INTEGRATIONS } from "@/lib/integrations-fallback";
import { badgedComingSoonKeys } from "@/lib/pillar-channels";
import { findBundleTier, formatPeaks, getPricing, marketingTrialDays, resolveCountry } from "@/lib/pricing";
import { suiteModuleSlugs } from "@/lib/pricing-catalog";
import { getPage } from "@/lib/seo/pages";
import { pageMeta } from "@/lib/seo/metadata";
import { faqPageLd, organizationLd, webSiteLd } from "@/lib/seo/structured-data";
import { SHOPIFY_GROUPS } from "@/lib/shopify-features";
import { JsonLd } from "@/components/marketing/seo/json-ld";
import { approvedTrialSentence, hasTrial, trialNote, trialStart } from "@/lib/trial-copy";

export const metadata = pageMeta("home");

/**
 * Trial → plan: the current pricing architecture (billing plan D19). There is no free tier and no per-module Pro: a
 * new account's first business starts on a Peakhour Suite trial when the catalog gives one (once per person, P3.1d),
 * and buys Suite, or Agency for many businesses, to keep going. Do not reintroduce "Free plan" or "Move to Pro".
 * Every trial sentence and every price on this page is the catalog's (`marketingTrialDays` / `getPricing` ->
 * `lib/trial-copy`, `lib/pricing`; owner rule 2026-10-06): no trial, no promise; no price row, no number.
 *
 * The design is the concept artifact (2026-12): see components/concept. Sample content (Neel & Co.) is labelled as such.
 */

// Same validator as /auth: sanitises a tampered ?ref= so the redirect target only ever carries a well-formed code.
const REFERRAL_CODE_PATTERN = /^[0-9A-Z]{4,32}$/;

/** The closing ask, phrased for the door that is actually open (the sentence above the button, from the same fact). */
function closingLede(mode: PlatformSignupMode, trialDays: number | null): string {
  const tail = "run your store, content, ads and Google listing on one plan.";
  switch (mode) {
    case "waitlist_only":
      return `Join the Peakhour waitlist and ${tail}`;
    case "invite_only":
      return `Request an invite and ${tail}`;
    case "closed":
      return `Peakhour opens soon, and will ${tail}`;
    case "open":
      return hasTrial(trialDays) ? `Start a free trial of Peakhour and ${tail}` : `Start with Peakhour and ${tail}`;
  }
}

/** The groups of Peakhour for Shopify (lib/shopify-features), each with the emoji of the pillar it sits nearest. */
const GROUP_IMG: Record<string, string> = {
  sell: "e-support.webp",
  shelves: "e-commerce.webp",
  run: "e-growth.webp",
  catalogue: "e-presence.webp",
  content: "e-content.webp",
  control: "e-app.webp",
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string | string[]; n?: string | string[]; country?: string | string[] }>;
}) {
  // Back-compat redirect for waitlist share links minted with the old `/?ref=...` shape: forward to /auth so the
  // inviter code is captured and the inviter credited on signup. `n` (cache-bust nonce) is forwarded when present.
  const params = await searchParams;
  const refRaw = Array.isArray(params.ref) ? params.ref[0] : params.ref;
  const nRaw = Array.isArray(params.n) ? params.n[0] : params.n;
  if (refRaw) {
    const refUpper = refRaw.toUpperCase();
    if (REFERRAL_CODE_PATTERN.test(refUpper)) {
      const qs = new URLSearchParams({ ref: refUpper });
      if (nRaw) qs.set("n", nRaw);
      redirect(`/auth?${qs.toString()}`);
    }
  }

  // The same country resolution /pricing runs: a chosen country, else the geo header.
  const country = resolveCountry(params.country, (await headers()).get("x-vercel-ip-country"));
  // Integration catalog from the platform resolver (CMS-driven, env-gated, stage-capped); the static list below is the
  // fallback so the landing never hard-fails, on an EMPTY published set too, not just a null catalog.
  const [catalog, trialDays, pricing] = await Promise.all([getPublicCatalog(), marketingTrialDays(), getPricing(country)]);
  const platform = catalog?.platform;
  const knownMode = platform?.signupMode;
  const signupMode = knownMode ?? "open";
  const closingNote = trialNote(trialDays, knownMode);
  const published = catalog ? publicMarketingIntegrations(catalog.integrations) : [];
  const badged = new Set(badgedComingSoonKeys({ published, all: catalog?.integrations ?? [] }));
  const stripItems: StripItem[] = published.length
    ? published.map((i) => ({
        id: i.key,
        name: i.name,
        // Read PER ROW (see badgedComingSoonKeys): it marks the connectors live under a pre-launch platform.
        comingSoon: badged.has(i.key),
        fallbackIcon: <IntegrationBrandIcon groupKey={i.display?.groupKey} integrationKey={i.key} name={i.name} />,
      }))
    : STATIC_FALLBACK_INTEGRATIONS.map((item) => ({
        id: item.key,
        name: item.name,
        comingSoon: false,
        fallbackIcon: <item.icon className="h-4 w-4" />,
      }));

  const page = await withCatalogCta(getPage("home"));
  const content = homeContent(closingLede(signupMode, knownMode ? trialDays : null));
  const cta = signupCta(signupMode, trialDays);
  const suite = findBundleTier(pricing, "suite");
  const suiteTrial = knownMode ? trialDays : null;

  // The FAQ: the approved answers, plus the trial and Peaks answers only when the catalog backs them.
  const peaksIncluded = typeof suite?.peaksIncluded === "number" ? formatPeaks(suite.peaksIncluded) : null;
  const when = trialStart(knownMode, suiteTrial);
  const faqs = [
    ...content.faqs,
    ...(when === "now"
      ? [{ q: "How does the free trial work?", a: `Start a ${suiteTrial}-day free trial and use everything. No credit card needed.` }]
      : when === "on_approval"
        ? [{ q: "How does the free trial work?", a: `${approvedTrialSentence(suiteTrial as number)} No credit card needed.` }]
        : []),
    {
      q: "What are Peaks?",
      a: peaksIncluded
        ? `Peaks are how Peakhour counts work, like drafting a post or answering a chat. Peakhour Suite includes ${peaksIncluded} a month.`
        : "Peaks are how Peakhour counts work, like drafting a post or answering a chat. Peakhour Suite includes a monthly amount.",
    },
  ];

  const banner =
    platform?.banner?.enabled && platform.banner.copy ? (
      <div
        role="status"
        className={
          "flex items-center justify-center gap-2 border-b px-4 py-2 text-center text-sm " +
          (platform.banner.tone === "warn"
            ? "bg-warning/15 text-warning-on-tint"
            : platform.banner.tone === "success"
              ? "bg-success/15 text-success-on-tint"
              : "bg-state-info/15 text-state-info-on-tint")
        }
      >
        {/* Leading icon so the tone is not conveyed by color alone (a11y). */}
        {platform.banner.tone === "warn" ? (
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
        ) : platform.banner.tone === "success" ? (
          <CheckCircle2 className="size-4 shrink-0" aria-hidden />
        ) : (
          <Info className="size-4 shrink-0" aria-hidden />
        )}
        <span>{platform.banner.copy}</span>
      </div>
    ) : null;

  return (
    <DaylightShell banner={banner}>
      {/* The company and the site, on the home page only (Bible 9.2): from SITE and the brand lockup, nothing the page does not show. */}
      <JsonLd data={organizationLd()} />
      <JsonLd data={webSiteLd()} />
      <JsonLd data={faqPageLd(faqs)} />
      <ConceptRoot>
        <section className="hero" aria-labelledby="hero-h">
          <div className="wrap">
            <p className="kick rv">Every hour is Peakhour</p>
            <h1 id="hero-h" className="rv">
              <b>Spend your hours growing your business.</b> <span className="y">Not running it.</span>
            </h1>
            <p className="lede rv">{content.directAnswer}</p>
            <div className="cta rv">
              <Link className="btn pk" href={page.primaryCta.href}>
                {page.primaryCta.label}
              </Link>
              <a className="btn ln" href="#film">
                ▶ Watch the 2-minute film
              </a>
            </div>
            <SquadLinks className="p5 rv" />
          </div>
          <HomeStage />
        </section>

        <IntegrationStrip items={stripItems} />
        <ProblemSection />
        <TeamSection modules={HOME_MODULES} />

        <section className="band paper tog" id="together" aria-labelledby="together-h">
          <div className="wrap">
            <p className="kick">How they work together</p>
            <h2 id="together-h" style={{ marginTop: 18, maxWidth: 900 }}>
              They talk to each other. So you don’t have to.
            </h2>
            <HomeTogether />
          </div>
        </section>

        <section className="band" id="inbox" aria-labelledby="inbox-h">
          <div className="wrap">
            <p className="kick">One list</p>
            <h2 id="inbox-h" style={{ marginTop: 18, maxWidth: 980 }}>
              Your to-do list from every channel, in one place.
            </h2>
            <p className="lede">WhatsApp, Instagram, Shopify, ads and Google, brought together. No more hopping between apps.</p>
            <HomeInbox />
            <p className="sample">Sample tasks. Try the buttons.</p>
          </div>
        </section>

        <PocketSection />

        <section className="band ink filmb" id="film" aria-labelledby="film-h">
          <div className="wrap g">
            <div>
              <p className="kick">The film</p>
              <h2 id="film-h" style={{ marginTop: 18 }}>
                Two minutes. The whole business.
              </h2>
              <p className="lede">Our launch film, start to finish: one store, five jobs, one platform.</p>
              <p className="len">2 minutes · sound on</p>
            </div>
            <SiteVideo name="launch-film" />
          </div>
        </section>

        <ShopifyTeaser
          shopifyHref="/shopify"
          groups={SHOPIFY_GROUPS.map((g) => ({ id: g.id, name: g.name, img: GROUP_IMG[g.id] ?? "e-app.webp" }))}
        />

        <section className="band" id="pricing" aria-labelledby="pricing-h">
          <div className="wrap">
            <p className="kick">Pricing</p>
            <h2 id="pricing-h" style={{ marginTop: 18 }}>
              One team. One price.
            </h2>
            <div style={{ marginTop: 52 }}>
              <ConceptPriceCard
                tier={suite ?? null}
                includedSlugs={suiteModuleSlugs(pricing)}
                cta={cta}
                openSignup={signupMode === "open"}
                trialWhen={when}
                country={country}
                scopeAction="/#pricing"
              />
            </div>
          </div>
        </section>

        <ConceptFaq
          kicker="FAQ"
          title="Questions to help you start faster."
          lede={
            <>
              More about{" "}
              <Link href="/how-it-works" style={{ textDecoration: "underline" }}>
                how Peakhour works
              </Link>
              .
            </>
          }
          faqs={faqs}
        />

        <section className="band paper related-l" aria-label="Related pages">
          <div className="wrap">
            <ContextualLinks links={content.related} />
          </div>
        </section>

        <section className="fin2" id="start" aria-labelledby="start-h">
          <div className="wrap">
            <h2 id="start-h">Your next peak hour is already on its way.</h2>
            <div className="jf">
              <p style={{ font: "600 20px var(--hf)", color: "var(--day)" }}>{content.closing.body}</p>
              {!cta.disabled && (
                <Link className="btn pk" href={cta.href}>
                  {cta.label}
                </Link>
              )}
              <p className="fine">
                {closingNote ? `${closingNote} · ` : ""}On Shopify? <Link href="/shopify#install">Install the app</Link>
              </p>
            </div>
          </div>
        </section>
      </ConceptRoot>
    </DaylightShell>
  );
}
