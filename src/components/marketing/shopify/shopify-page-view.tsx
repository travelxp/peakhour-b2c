import type { PlatformSignupMode } from "@/lib/catalog";
import { trialNote } from "@/lib/trial-copy";
import Link from "next/link";
import { StatusChip } from "@/components/marketing/pricing/status-chip";
import { Breadcrumbs } from "@/components/marketing/seo/breadcrumbs";
import { ContextualLinks } from "@/components/marketing/seo/contextual-links";
import { ConceptFaq } from "@/components/concept/faq";
import { Cimg } from "@/components/concept/img";
import { ConceptPriceCard } from "@/components/concept/price-card";
import { ConceptRoot } from "@/components/concept/root";
import { ShopifyTry, TryButton } from "@/components/concept/shopify-try";
import { SOON_TRY, type TryKey } from "@/components/concept/shopify-try-keys";
import { PeakhourMark } from "@/components/shared/peakhour-logo";
import type { SignupCta } from "@/lib/catalog";
import { safeJsonLd } from "@/lib/json-ld";
import { CHANNELS, suiteModuleSlugs } from "@/lib/pricing-catalog";
import {
  findBundleTier,
  formatMonthly,
  endingLine,
  formatOfferMonthly,
  formatPeaks,
  hasMonthlyOffer,
  offerMonthly,
  suiteTrialDays,
  yearlyPrice,
  type PricingResponse,
} from "@/lib/pricing";
import {
  SHOPIFY_GROUPS,
  SHOPIFY_MORE,
  SHOPIFY_OWNER_WHATSAPP,
  SHOPIFY_SEO,
  SHOPIFY_STEPS,
  shopifyFaq,
  shopifyHeroTicks,
  shopifyInstallCta,
  shopifyJsonLd,
  shopifyTrialNote,
  shopifyTrust,
  type ShopifyInstallCta,
} from "@/lib/shopify-features";
import { SITE } from "@/lib/utils";
import { ShopifyCompareSection } from "./shopify-compare-section";
import { ShopifyFeaturesSection } from "./shopify-features-section";
import { ShopifyOwnerChat } from "./shopify-owner-chat";

/** The trail the hero draws and the BreadcrumbList states: one array, through the kit's Breadcrumbs. */
const SHOPIFY_CRUMBS = [
  { label: "Home", href: "/" },
  { label: "Peakhour for Shopify", href: SHOPIFY_SEO.path },
];

/**
 * "Six store jobs, handled": the concept artifact's six cards, in its words (owner 2026-12-15: the artifact wins on
 * copy). The time stamp is a design motif, not a claim. `soon` marks the two jobs no capability record backs yet
 * (win back a cart, the Brief): they are shown, labelled "Coming soon", and their demos say so too.
 */
const JOBS: { k: TryKey; img: string; time: string; h: string; p: string }[] = [
  { k: "ask", img: "e-support.webp", time: "2:14 am", h: "Shopping assistant", p: "Answers from your real catalogue, sizes and delivery times." },
  { k: "rails", img: "e-commerce.webp", time: "11:20 am", h: "Smart Rails", p: "“Complete the look” suggestions that say why." },
  { k: "catalog", img: "e-content.webp", time: "4:00 pm", h: "Catalogue checks", p: "Missing sizes, photos and mismatched prices, with fixes drafted." },
  { k: "cod", img: "e-support.webp", time: "12:05 pm", h: "COD confirmation", p: "Cash-on-delivery orders confirmed on WhatsApp before they ship." },
  { k: "cart", img: "e-growth.webp", time: "7:30 pm", h: "Abandoned carts", p: "One friendly reminder, with what goes with it, for your yes." },
  { k: "brief", img: "e-app.webp", time: "8:00 am", h: "The Brief", p: "Your store’s night, in one message at 8 am." },
];

/**
 * Per group of lib/shopify-features: the emoji of the pillar it sits nearest, the artifact's time-of-day stamp (a
 * design motif, not a claim) and the sample-store demo that shows it, when there is one. Groups with no demo get no
 * "Try it" button: nothing is demonstrated that the app does not do.
 */
const GROUP_META: Record<string, { img: string; time: string; demo?: TryKey }> = {
  sell: { img: "e-support.webp", time: "2:14 am", demo: "ask" },
  shelves: { img: "e-commerce.webp", time: "11:20 am", demo: "rails" },
  run: { img: "e-growth.webp", time: "12:05 pm", demo: "cod" },
  catalogue: { img: "e-presence.webp", time: "4:00 pm", demo: "catalog" },
  content: { img: "e-content.webp", time: "7:30 pm" },
  control: { img: "e-app.webp", time: "8:00 am" },
};

/**
 * The body of /shopify ("Peakhour for Shopify"), between the Header and the Footer, in the concept design (components/
 * concept). Pure: every fact it states (price, trial, Peaks allowance, whether the connector is coming soon) arrives as
 * a prop from the page, so a test can render it from a fixture. See lib/shopify-features.ts for the copy. Sample
 * content (the Neel & Co. store) is labelled as a sample.
 */
export function ShopifyPageView({
  pricing,
  country = "DEFAULT",
  comingSoon,
  signup,
  signupMode,
}: {
  pricing: PricingResponse | null;
  /** The country `pricing` was fetched for (`resolveCountry`). */
  country?: string;
  /** The catalog marks the shopify connector coming soon (pillar-channels). */
  comingSoon: boolean;
  /** `signupCta(...)`: what the hero shows in place of Install while coming soon. */
  signup: SignupCta;
  /** The catalog's signup mode: decides whether a trial starts now or on approval (lib/trial-copy). Left out when the catalog is unreadable: no trial is promised then. */
  signupMode?: PlatformSignupMode;
}) {
  const suite = findBundleTier(pricing, "suite");
  const trialDays = suiteTrialDays(pricing);
  const trialLine = trialNote(trialDays, signupMode);
  const install = shopifyInstallCta({
    comingSoon,
    installHref: CHANNELS.shopify.href,
    signup,
  });
  const peaks = typeof suite?.peaksIncluded === "number" ? formatPeaks(suite.peaksIncluded) : null;
  const suiteEnds = suite ? endingLine(suite.pricing, "monthly") : null;
  // The cost answer is the catalog's: price (campaign price when one is live), yearly price and Peaks allowance.
  const cost = suite
    ? `${suite.name} is ${hasMonthlyOffer(suite.pricing) ? formatOfferMonthly(suite.pricing) : formatMonthly(suite.pricing)} a month${
        yearlyPrice(suite.pricing) ? `, or ${yearlyPrice(suite.pricing)?.price} a year` : ""
      }${peaks ? `, with ${peaks} Peaks a month` : ""}.${suiteEnds ? ` The monthly price holds ${suiteEnds.replace(/^For/, "for").replace(/\.$/, "")}.` : ""}`
    : null;
  const faqs = shopifyFaq({ trialDays, peaksIncluded: peaks, cost, comingSoon });
  const jsonLd = shopifyJsonLd({
    url: `${SITE.url.replace(/\/$/, "")}${SHOPIFY_SEO.path}`,
    faqs,
    // The price the card shows: the campaign price when one is live.
    offer: suite
      ? {
          price: hasMonthlyOffer(suite.pricing) ? offerMonthly(suite.pricing) : suite.pricing.monthly,
          currency: suite.pricing.currency,
        }
      : null,
  });
  // The pricing card's button: the same decision as the hero's.
  const cardCta: SignupCta =
    install.kind === "install" ? { label: install.label, href: install.href } : install.signup;
  const trust = shopifyTrust(comingSoon);

  return (
    <ConceptRoot>
      {jsonLd.map((graph, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(graph) }} />
      ))}

      {/* Hero */}
      <section className="phero" aria-labelledby="shopify-h1" style={{ background: "radial-gradient(90% 60% at 70% 0%,var(--glow),var(--day) 60%)" }}>
        <div className="wrap pg2">
          <div>
            <Breadcrumbs crumbs={SHOPIFY_CRUMBS} />
            <p className="kick" style={{ marginTop: 18 }}>Peakhour for Shopify</p>
            <h1 id="shopify-h1" style={{ marginTop: 18, fontSize: "clamp(46px,6.4vw,96px)" }}>
              Your store, open every hour.
            </h1>
            <p className="lede">
              Answers shoppers, suggests what goes with it, keeps your catalogue clean and confirms COD orders on WhatsApp. You approve what goes out.
            </p>
            <div className="cta" style={{ marginTop: 30 }}>
              <InstallActions install={install} />
              <a className="btn ln" href="#try">
                Try the sample store
              </a>
            </div>
            <ul className="sample" style={{ listStyle: "none", padding: 0, display: "flex", flexWrap: "wrap", gap: "4px 18px" }}>
              {["Works with current Shopify themes", ...shopifyHeroTicks(trialDays, comingSoon)].map((tick) => (
                <li key={tick}>{tick}</li>
              ))}
            </ul>
          </div>
          <div style={{ position: "relative" }}>
            <div className="ui mini2">
              <div className="bar">
                <i />
                <i />
                <i />
                <span>neelandco.in · sample store</span>
              </div>
              <div className="bd2">
                <div className="pimg">
                  <Cimg src="shirt.jpg" alt="Ivory satin shirt" w={530} h={662} eager />
                </div>
                <div>
                  <b className="pn">Ivory satin shirt</b>
                  <p className="mono" style={{ marginTop: 6, fontSize: 17 }}>₹2,499</p>
                  <div className="qb">
                    “Is this in XL? I need it in Pune by Friday.”
                    <br />
                    Yes, XL is in stock. Order before 6 PM and it arrives Thursday.
                    <small>Answered from your catalogue in 2 s</small>
                  </div>
                  <div className="rl3">
                    {[
                      ["pants.jpg", "Bought together"],
                      ["bag.jpg", "Bought together"],
                      ["earrings.jpg", "Most added at checkout"],
                    ].map(([img, label], i) => (
                      <div key={i}>
                        <div className="pimg">
                          <Cimg src={img} w={130} h={130} />
                        </div>
                        <small>{label}</small>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <Cimg className="emo bob" src="e-commerce.webp" w={90} h={109} eager style={{ position: "absolute", width: 90, top: -40, right: -20 }} />
            <p className="sample">Sample store, sample data.</p>
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <section aria-label="What to expect" className="strip">
        <div className="wrap" style={{ flexWrap: "wrap", gap: "10px 28px" }}>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: "8px 28px", fontSize: 14.5, color: "var(--ink)" }}>
            {trust.map((t) => (
              <li key={t} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className="tick" aria-hidden>✓</span>
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Six store jobs: the artifact's cards */}
      <section className="band" id="jobs" aria-labelledby="jobs-h" style={{ paddingTop: 40 }}>
        <div className="wrap">
          <p className="kick">Inside your store</p>
          <h2 id="jobs-h" style={{ marginTop: 16 }}>
            Six store jobs, handled.
          </h2>
          <div className="six">
            {JOBS.map((j) => (
              <div className="sx rv" key={j.k}>
                <Cimg src={j.img} w={56} h={68} />
                <span className="t">{j.time}</span>
                <h3>
                  {j.h}
                  {SOON_TRY.includes(j.k) && (
                    <span className="chip wait" style={{ marginLeft: 10, verticalAlign: "middle" }}>
                      Coming soon
                    </span>
                  )}
                </h3>
                <p>{j.p}</p>
                <TryButton k={j.k} />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Try it */}
      <section className="band paper" id="try" aria-labelledby="try-h">
        <div className="wrap">
          <p className="kick">Try it</p>
          <h2 id="try-h" style={{ marginTop: 16 }}>
            Try it on a sample store.
          </h2>
          <p className="lede">Neel &amp; Co. is a made-up womenswear brand with Peakhour switched on. Pick a job and do it yourself.</p>
          <ShopifyTry />
          <p className="sample">Sample store, sample data.</p>
        </div>
      </section>

      {/* Install */}
      <section className="band ink" id="install" aria-labelledby="install-h" style={{ borderTop: "1px solid var(--line)" }}>
        <div className="wrap pg2">
          <div>
            <p className="kick">{install.kind === "install" ? "Install" : "Coming soon"}</p>
            {install.kind === "install" ? (
              <>
                <h2 id="install-h" style={{ marginTop: 16 }}>
                  Up and running before lunch.
                </h2>
                <div className="st4">
                  {SHOPIFY_STEPS.map((s, i) => (
                    <div key={s.title} className="rv">
                      <b>{i + 1}</b>
                      <div>
                        <h3>{s.title}</h3>
                        <p>{s.body}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <h2 id="install-h" style={{ marginTop: 16 }}>
                  Peakhour for Shopify is coming soon.
                </h2>
                <p className="lede">The Shopify App Store listing is not open yet. You can start with Peakhour on peakhour.ai in the meantime.</p>
              </>
            )}
          </div>
          <div className="ibox">
            <PeakhourMark className="mx-auto mb-6 size-16" />
            <h3 style={{ textAlign: "center" }}>{install.kind === "install" ? "Install Peakhour" : "Start with Peakhour"}</h3>
            {trialDays !== null && trialDays > 0 && (
              <p style={{ textAlign: "center", color: "var(--dim)", marginTop: 8 }}>
                {install.kind === "install" ? shopifyTrialNote(trialDays) : trialLine}
              </p>
            )}
            <div style={{ display: "grid", gap: 12, justifyItems: "center", marginTop: 24 }}>
              <InstallActions install={install} wide />
            </div>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="band" id="pricing" aria-labelledby="pricing-h">
        <div className="wrap">
          <p className="kick">Pricing</p>
          <h2 id="pricing-h" style={{ marginTop: 18 }}>
            One team. One price.
          </h2>
          {!comingSoon && <p className="lede">One plan, billed through Shopify.</p>}
          <div style={{ marginTop: 52 }}>
            <ConceptPriceCard
              tier={suite ?? null}
              includedSlugs={suiteModuleSlugs(pricing)}
              cta={cardCta}
              openSignup={false}
              trialWhen={comingSoon ? "on_approval" : "none"}
              // Coming soon, the button is the peakhour.ai signup, so the card is the plain Suite card: its trial is
              // not billed through Shopify.
              channel={comingSoon ? undefined : "shopify"}
              country={country}
              scopeAction="/shopify#pricing"
            />
          </div>
        </div>
      </section>

      <ConceptFaq
        id="faq"
        kicker="Shopify questions"
        title="Before you install."
        faqs={faqs.map((f) => (f.q === "What does it cost?" ? { ...f, link: { href: "#pricing", label: "See pricing" } } : f))}
      />

      {/* Every feature, by group (lib/shopify-features): the long list behind the six jobs */}
      <section className="band" id="features" aria-labelledby="features-h">
        <div className="wrap">
          <p className="kick">Every feature</p>
          <h2 id="features-h" style={{ marginTop: 16 }}>
            {SHOPIFY_GROUPS.length === 6 ? "Six" : SHOPIFY_GROUPS.length} parts of the app, in full.
          </h2>
          <p className="lede">Every feature here is built, and you stay in charge of all of it. Pick one to try it on the sample store.</p>
          <nav className="jump" aria-label="Jump to a group">
            {SHOPIFY_GROUPS.map((g) => (
              <a key={g.id} href={`#${g.id}`}>
                {g.name}
              </a>
            ))}
          </nav>
          <div className="six">
            {SHOPIFY_GROUPS.map((g) => {
              const meta = GROUP_META[g.id] ?? { img: "e-app.webp", time: "" };
              return (
                <div className="sx rv" id={g.id} key={g.id}>
                  <Cimg src={meta.img} w={56} h={68} />
                  {meta.time && <span className="t">{meta.time}</span>}
                  <h3>{g.name}</h3>
                  <p>{g.blurb}</p>
                  <ul className="flist">
                    {g.features.map((f) => (
                      <li key={f.id} id={f.id}>
                        {f.title}
                      </li>
                    ))}
                  </ul>
                  {meta.demo && <TryButton k={meta.demo} />}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Peakhour on WhatsApp, for the merchant */}
      <section className="band ink" id="whatsapp" aria-labelledby="whatsapp-h">
        <div className="wrap pg2">
          <div>
            <p className="kick">{SHOPIFY_OWNER_WHATSAPP.eyebrow}</p>
            <h2 id="whatsapp-h" style={{ marginTop: 16 }}>
              {SHOPIFY_OWNER_WHATSAPP.headline} <span className="hl">{SHOPIFY_OWNER_WHATSAPP.accent}</span>
            </h2>
            <p className="lede">{SHOPIFY_OWNER_WHATSAPP.lede}</p>
            <div className="st4">
              {SHOPIFY_OWNER_WHATSAPP.points.map((p, i) => (
                <div key={p.id} className="rv">
                  <b>{i + 1}</b>
                  <div>
                    <h3>{p.title}</h3>
                    <p>{p.body}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="sample">{SHOPIFY_OWNER_WHATSAPP.note}</p>
          </div>
          <ShopifyOwnerChat />
        </div>
      </section>

      {/* One link per published Shopify feature page (SEO-8), from the registry; nothing until one is published. */}
      <ShopifyFeaturesSection />

      {/* The top comparisons and the directory link (CMP-HUB); only what a visitor can open, nothing while all are drafts on production. */}
      <ShopifyCompareSection />

      {/* The rest of Peakhour */}
      <section className="band paper related-l" aria-labelledby="more-h">
        <div className="wrap">
          <p className="kick">The rest of Peakhour</p>
          <h2 id="more-h" style={{ margin: "16px 0 36px", fontSize: "clamp(28px,3.4vw,46px)" }}>
            Your plan covers more than your store.
          </h2>
          <ContextualLinks links={SHOPIFY_MORE.map((m) => ({ href: m.href, label: m.title, note: m.body }))} />
        </div>
      </section>

      {/* Closing */}
      <section className="fin2" aria-labelledby="closing-h">
        <div className="wrap">
          <h2 id="closing-h">Your store, open every hour.</h2>
          <div className="jf">
            <p style={{ font: "600 20px var(--hf)", color: "var(--day)" }}>
              {install.kind === "install" ? "Install Peakhour for Shopify" : "Start with Peakhour"}
            </p>
            <p className="fine" style={{ marginTop: -6 }}>
              Current themes · No code{install.kind === "install" ? (trialDays !== null && trialDays > 0 ? ` · ${trialDays}-day free trial` : "") : trialLine ? ` · ${trialLine}` : ""}
            </p>
            <InstallActions install={install} wide />
            <Link className="btn ln" href="/" style={{ color: "var(--day)", borderColor: "var(--line2)" }}>
              See everything Peakhour does
            </Link>
          </div>
        </div>
      </section>
    </ConceptRoot>
  );
}

/**
 * The install button, or (coming soon) the chip and the platform's signup button. One decision, used by the hero, the
 * install card and the closing band.
 */
function InstallActions({ install, wide = false }: { install: ShopifyInstallCta; wide?: boolean }) {
  const style = wide ? { width: "100%" } : undefined;
  if (install.kind === "install") {
    return (
      <a href={install.href} target="_blank" rel="noopener noreferrer" className="btn pk" style={style}>
        {install.label}
      </a>
    );
  }
  return (
    <>
      <StatusChip status="coming_soon" />
      {!install.signup.disabled && (
        <Link href={install.signup.href} className="btn pk" style={style}>
          {install.signup.label}
        </Link>
      )}
    </>
  );
}
