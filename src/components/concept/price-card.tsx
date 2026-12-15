import Link from "next/link";
import { PriceScope } from "@/components/marketing/pricing/price-scope";
import type { SignupCta } from "@/lib/catalog";
import {
  formatMonthly,
  formatOfferMonthly,
  formatPeaks,
  hasMonthlyOffer,
  offerBadge,
  PRICE_AT_SIGNUP,
  suiteCtaLabel,
  yearlyPrice,
  type ResolvedProductTier,
} from "@/lib/pricing";
import { pricingPillar } from "@/lib/pricing-catalog";
import type { PillarSlug } from "@/lib/pillars";
import { shopifyTrialNote } from "@/lib/shopify-features";
import type { TrialStart } from "@/lib/trial-copy";
import { Cimg } from "./img";

const PILLAR_IMG: Record<string, string> = {
  commerce: "e-commerce.webp",
  content: "e-content.webp",
  growth: "e-growth.webp",
  support: "e-support.webp",
  presence: "e-presence.webp",
};

/**
 * What each module line says in the concept artifact (the artifact wins on copy, owner 2026-12-15). Each line keeps the
 * status the capability records give it: Presence is in beta, the shared inbox and Google Ads are coming soon.
 */
const CARD_PROMISE: Partial<Record<PillarSlug, string>> = {
  presence: "Google profile edits and review replies, approved by you. In beta.",
  commerce: "A shop assistant that answers buyers from your real catalogue, 24/7.",
  content: "Social, blog and newsletters, drafted in your voice, on schedule.",
  support: "See what shoppers asked that the assistant couldn’t answer. Shared inbox coming soon.",
  growth: "Campaign drafts, Meta and X ads and LinkedIn posts, with your approval. Google Ads coming soon.",
};

/**
 * The concept's one-price card. Every number is the catalog's, as on /pricing (the same `lib/pricing` helpers and the
 * same SuiteCard rules): price, campaign offer, yearly price, Peaks allowance, trial line and the module list. With no
 * Suite row it says the price is shown at sign-up and states no number.
 */
export function ConceptPriceCard({
  tier,
  includedSlugs,
  cta,
  openSignup,
  trialWhen,
  channel,
  country,
  scopeAction,
}: {
  tier: ResolvedProductTier | null;
  includedSlugs: PillarSlug[];
  cta: SignupCta;
  openSignup: boolean;
  trialWhen: TrialStart;
  channel?: "shopify";
  country: string;
  scopeAction: string;
}) {
  if (!tier) return <p className="lede">{PRICE_AT_SIGNUP}</p>;
  const shopify = channel === "shopify";
  const external = shopify && cta.href.startsWith("http");
  const p = tier.pricing;
  const offer = hasMonthlyOffer(p);
  const yearly = yearlyPrice(p);
  const badge = offerBadge(p);
  const peaks = tier.peaksIncluded;
  return (
    <div className="price">
      <div className="l">
        <span className="chip pk">Everything, one price</span>
        {badge && (
          <span className="chip" style={{ marginLeft: 8 }}>
            {badge}
          </span>
        )}
        <h3 style={{ marginTop: 20 }}>{tier.name}</h3>
        <p style={{ color: "var(--dim)", marginTop: 6 }}>{tier.tagline || "Every Peakhour product for one price"}</p>
        <div className="amt">
          <b>{offer ? formatOfferMonthly(p) : formatMonthly(p)}</b>
          <span>/month</span>
          {offer && (
            <span style={{ textDecoration: "line-through", marginLeft: 6 }}>
              <span className="sr-only">normally </span>
              {formatMonthly(p)}
            </span>
          )}
        </div>
        {yearly && (
          <p className="yr">
            {yearly.price} billed yearly
            {yearly.list && (
              <>
                {" "}
                <span className="sr-only">, normally </span>
                <s>{yearly.list}</s>
              </>
            )}
          </p>
        )}
        <div className="scope">
          <PriceScope pricing={p} country={country} action={scopeAction} />
        </div>
        {typeof peaks === "number" && (
          <div className="pkb">
            <b>{formatPeaks(peaks)}</b> <span style={{ color: "var(--dim)" }}>Peaks a month</span>
            <p style={{ fontSize: 14, color: "var(--dim)", marginTop: 4 }}>
              Peaks power the work across everything in Peakhour Suite.
            </p>
          </div>
        )}
        <div className="cta">
          {cta.disabled ? (
            <span aria-disabled="true" className="btn ln" style={{ opacity: 0.7, cursor: "not-allowed" }}>
              {cta.label}
            </span>
          ) : (
            <Link
              href={cta.href}
              className="btn pk"
              {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            >
              {openSignup ? suiteCtaLabel(p.trialDays) : cta.label}
            </Link>
          )}
        </div>
        {p.trialDays > 0 && (shopify || trialWhen !== "none") && (
          <small>
            {shopify
              ? shopifyTrialNote(p.trialDays)
              : trialWhen === "now"
                ? `${p.trialDays}-day free trial · no card to start`
                : `${p.trialDays}-day free trial once approved · no card`}
          </small>
        )}
      </div>
      <div className="r">
        <p className="kick">{includedSlugs.length > 0 ? "Included in Peakhour Suite" : "What’s included"}</p>
        <ul>
          {includedSlugs.map((slug) => {
            const meta = pricingPillar(slug);
            return (
              <li key={slug}>
                <Cimg src={PILLAR_IMG[slug] ?? "e-app.webp"} w={36} h={36} />
                <div>
                  <b>Peakhour {meta.name}</b>
                  <span>{CARD_PROMISE[slug] ?? meta.promise}</span>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="peaksx">
          <b>What are Peaks?</b> They’re how Peakhour counts work, like drafting a post or answering a chat. You only use
          them when Peakhour does something.{" "}
          {shopify
            ? "One plan, one invoice through Shopify. New modules are included as they ship."
            : "One login, one Peaks wallet, one invoice. New modules are included as they ship."}
        </p>
      </div>
    </div>
  );
}
