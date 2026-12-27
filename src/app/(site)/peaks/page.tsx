import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { evidenceOf } from "@/content/pages/shared";
import { Cimg } from "@/components/concept/img";
import { ConceptFaq } from "@/components/concept/faq";
import { ConceptRoot } from "@/components/concept/root";
import { JsonLd } from "@/components/marketing/seo/json-ld";
import { DaylightShell } from "@/components/marketing/seo/shell";
import { peaksContent, peaksNeedPlanSentence } from "@/content/pages/peaks";
import { getPublicCatalog } from "@/lib/catalog";
import { signupDoor } from "@/lib/signup-door";
import { formatPackPrice, formatPackUnitPrice, getPeaks, type PeakPack } from "@/lib/peaks";
import { bestValueKey, perThousandLabel } from "@/lib/peaks-pack-unit-price";
import { PEAKS_REFUND_SENTENCE } from "@/lib/peaks-refund-terms";
import { findBundleTier, formatPeaks, getPricing, hasCountryOverride, resolveCountry, suiteTrialDays, withCountry } from "@/lib/pricing";
import { pageMeta } from "@/lib/seo/metadata";
import { getPage } from "@/lib/seo/pages";
import { canOpen } from "@/lib/seo/publish";
import { pathFor } from "@/lib/seo/resolve";
import { breadcrumbListLd, faqPageLd } from "@/lib/seo/structured-data";
import { fmtNum } from "@/lib/number-format";

export const metadata = pageMeta("peaks");

/** What each job size means in the "What uses Peaks" cards: dots show RELATIVE size, never a rate (the account holds the rates). */
const JOBS: { name: string; img: string; rows: [string, 1 | 2 | 3][] }[] = [
  { name: "Commerce", img: "e-commerce.webp", rows: [["Answer a shopper", 1], ["Suggest a Smart Rail", 2], ["Check the catalogue", 3]] },
  { name: "Content", img: "e-content.webp", rows: [["Write a caption", 1], ["Draft a newsletter", 2], ["Plan a week of posts", 3]] },
  { name: "Growth", img: "e-growth.webp", rows: [["Daily campaign check", 1], ["Explain a change", 1], ["Build a campaign plan", 3]] },
  { name: "Support", img: "e-support.webp", rows: [["Reply on WhatsApp", 1], ["Confirm a COD order", 1]] },
  { name: "Presence", img: "e-presence.webp", rows: [["Draft a review reply", 1], ["Update your profile", 1], ["Weekly search check", 2]] },
];

/** The policy lines under the packs. */
const GOOD_TO_KNOW = (hasTrialOpen: boolean) => [
  peaksNeedPlanSentence(hasTrialOpen),
  "Purchased Peaks never expire and work across any Peakhour product.",
  PEAKS_REFUND_SENTENCE,
];

/** The sample wallet's spend by module, as a share of the allowance. A sample, labelled so; the numbers scale with the plan's allowance. */
const SAMPLE_SPEND: { name: string; color: string; pct: number }[] = [
  { name: "Support", color: "var(--c-support)", pct: 14 },
  { name: "Commerce", color: "var(--c-commerce)", pct: 10 },
  { name: "Content", color: "var(--c-content)", pct: 7 },
  { name: "Growth", color: "var(--c-growth)", pct: 4 },
  { name: "Presence", color: "var(--c-presence)", pct: 2 },
];

/**
 * /peaks, in the concept design. Server-rendered with the visitor's country (`?country=` beats the edge geo header, as on
 * /pricing), so the api returns packs and the plan's Peaks allowance in the right currency. Packs are data-driven from
 * peakhour-api `/v1/platform/peaks` (cfg_addons); with none published, the plan-managed fallback renders instead.
 */
export default async function PeaksPage({ searchParams }: { searchParams: Promise<{ country?: string | string[] }> }) {
  const record = getPage("peaks");
  if (!canOpen(record)) notFound();

  const h = await headers();
  const query = (await searchParams).country;
  const country = resolveCountry(query, h.get("x-vercel-ip-country"));
  // A country the visitor chose is carried to the pricing page, so the two quote one currency.
  const pricingHref = withCountry(pathFor("pricing"), hasCountryOverride(query) ? country : null);
  const presenceStatus = evidenceOf("presence.gbp_management").status;
  const presenceChip = presenceStatus === "live" ? null : presenceStatus === "beta" ? "Beta" : "Coming soon";
  const [peaks, pricing, catalog] = await Promise.all([getPeaks(country), getPricing(country), getPublicCatalog()]);
  const knownMode = catalog?.platform?.signupMode;
  const trialDays = suiteTrialDays(pricing);
  const { cta: door, when } = signupDoor(knownMode, trialDays);
  const packs = peaks?.packs ?? [];
  const bestKey = bestValueKey(packs);
  const suite = findBundleTier(pricing, "suite");
  const allowance = typeof suite?.peaksIncluded === "number" ? suite.peaksIncluded : null;
  const allowanceText = allowance !== null ? formatPeaks(allowance) : null;
  const content = peaksContent(when !== "none");

  const faqs = [
    { q: "What is a Peak?", a: "A unit of work. Every job the team does for you, like a reply, a draft or a check, uses some Peaks." },
    {
      q: "How many do I get?",
      a: allowanceText
        ? `Peakhour Suite includes ${allowanceText} Peaks a month, shared across Commerce, Content, Growth, Support and Presence.`
        : "Peakhour Suite includes a monthly allowance of Peaks, shared across Commerce, Content, Growth, Support and Presence.",
    },
    ...content.faqs,
  ];

  const fin =
    when === "now" ? `${trialDays} days free` : when === "on_approval" ? `${trialDays} days free once approved` : null;

  return (
    <DaylightShell>
      <JsonLd data={breadcrumbListLd([{ label: "Home", href: pathFor("home") }, { label: "Peaks", href: pathFor("peaks") }])} />
      <JsonLd data={faqPageLd(faqs)} />
      <ConceptRoot>
        <section className="phx" aria-labelledby="peaks-h">
          <div className="wrap pg2">
            <div>
              <p className="kick">Peaks</p>
              <h1 id="peaks-h">
                Peaks count the work. <span className="y">One wallet. Every job.</span>
              </h1>
              <p className="lede">
                Peaks are how Peakhour counts work. Every time the team does something for you, like answering a chat or drafting a post, it uses
                Peaks.{allowanceText ? ` Peakhour Suite includes ${allowanceText} every month.` : " Peakhour Suite includes a monthly allowance."}
              </p>
              <div className="cta" style={{ marginTop: 30 }}>
                {!door.disabled && (
                  <Link className="btn pk" href={door.href}>
                    {door.label}
                  </Link>
                )}
                <Link className="btn ln" href={pricingHref}>
                  See pricing
                </Link>
              </div>
            </div>
            {allowance !== null && <SampleWallet allowance={allowance} />}
          </div>
        </section>

        <section className="band" aria-labelledby="uses-h">
          <div className="wrap">
            <p className="kick">What uses Peaks</p>
            <h2 id="uses-h" style={{ marginTop: 16, maxWidth: 820 }}>
              Small jobs use a little. Big jobs use more.
            </h2>
            <div className="pu">
              {JOBS.map((j) => (
                <div key={j.name} className="rv">
                  <Cimg src={j.img} w={52} h={52} />
                  <h3>
                    {j.name} {j.name === "Presence" && presenceChip && <span className="chip wait">{presenceChip}</span>}
                  </h3>
                  <ul>
                    {j.rows.map(([label, size]) => (
                      <li key={label}>
                        <span>{label}</span>
                        <em className={`sz${size}`} role="img" aria-label={`size ${size} of 3`}>
                          <i />
                          <i />
                          <i />
                        </em>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <p className="sample">Dots show relative size. Exact Peak rates live in your account.</p>
          </div>
        </section>

        <section className="band paper" id="packs" aria-labelledby="packs-h">
          <div className="wrap">
            <p className="kick">Top-up packs</p>
            <h2 id="packs-h" style={{ marginTop: 16, maxWidth: 820 }}>
              One-time packs add Peaks to your balance.
            </h2>
            <p className="lede">Purchased Peaks never expire and work across every Peakhour product. No new subscription, no monthly reset.</p>
            {packs.length > 0 ? (
              <>
                <div className="packs">
                  {packs.map((pack) => (
                    <PackCard key={pack.key} pack={pack} bestValue={pack.key === bestKey} />
                  ))}
                </div>
                <p className="sample">Pack prices are in {currencyList(packs)}.</p>
              </>
            ) : (
              <p className="lede">
                Peaks come bundled with every paid plan. Self-serve top-up packs are rolling out soon. In the meantime, your plan’s allowance has you
                covered, and our team can add Peaks on request.{" "}
                <Link href={pricingHref} style={{ textDecoration: "underline" }}>
                  View plans
                </Link>
                .
              </p>
            )}
            <ul style={{ marginTop: 28, display: "grid", gap: 8, color: "var(--ash)", maxWidth: 760, paddingLeft: 20, listStyle: "disc" }}>
              {GOOD_TO_KNOW(when !== "none").map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </section>

        <ConceptFaq kicker="Peaks questions" title="Simple answers." faqs={faqs} />

        <section className="fin2" aria-labelledby="peaks-fin-h">
          <div className="wrap">
            <h2 id="peaks-fin-h">Your next peak hour is already on its way.</h2>
            <div className="jf">
              <p style={{ font: "600 20px var(--hf)", color: "var(--day)" }}>{allowanceText ? `${allowanceText} Peaks a month` : "Peaks with every plan"}</p>
              <p className="fine" style={{ marginTop: -6 }}>
                Included with Peakhour Suite{fin ? ` · ${fin}` : ""}
              </p>
              {!door.disabled && (
                <Link className="btn pk" href={door.href}>
                  {door.label}
                </Link>
              )}
              <Link className="btn ln" href={pricingHref} style={{ color: "var(--day)", borderColor: "var(--night)" }}>
                See pricing
              </Link>
            </div>
          </div>
        </section>
      </ConceptRoot>
    </DaylightShell>
  );
}

/** A made-up month for a made-up business, scaled to the plan's allowance and labelled Sample. */
function SampleWallet({ allowance }: { allowance: number }) {
  const spend = SAMPLE_SPEND.map((s) => ({ ...s, used: Math.round((allowance * s.pct) / 100) }));
  const left = allowance - spend.reduce((a, s) => a + s.used, 0);
  return (
    <div className="ui wal">
      <div className="hd">
        <b>Peaks this month</b> · Neel &amp; Co.<span className="t">Sample</span>
      </div>
      <div className="wbd">
        <div className="wtop">
          <div>
            <span className="mono big">{formatPeaks(left)}</span>
            <small>left of {formatPeaks(allowance)}</small>
          </div>
          <Cimg className="emo" src="e-clock.webp" w={84} h={84} eager />
        </div>
        <div className="wbar" role="img" aria-label="Sample Peaks spent by module">
          {spend.map((s) => (
            <i key={s.name} style={{ width: `${s.pct}%`, background: s.color }} title={s.name.toLowerCase()} />
          ))}
        </div>
        <div className="wleg">
          {spend.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}
              <b className="mono">{formatPeaks(s.used)}</b>
            </span>
          ))}
        </div>
        <p className="wnote">Resets every month · one wallet for the whole team</p>
      </div>
    </div>
  );
}

/** `bestValue` is derived from the unit prices (`bestValueKey`), never from the api's stored `highlight`, so the badge
 *  cannot contradict the per-1,000 line printed on the same card. */
function PackCard({ pack, bestValue }: { pack: PeakPack; bestValue: boolean }) {
  const unit = perThousandLabel(pack, (n) => formatPackUnitPrice(pack, n));
  return (
    <div className={`pack${bestValue ? " best" : ""}`}>
      {bestValue && <span className="chip pk">Best value</span>}
      <h3>{pack.name}</h3>
      <p className="pk-amt">
        {formatPackPrice(pack)}
        <small>one-time</small>
      </p>
      {unit && <p className="mono">{unit}</p>}
      <p style={{ color: "var(--ink)", fontWeight: 600 }}>
        <span className="mono">+{fmtNum(pack.credits)}</span> Peaks added
      </p>
      <p>Added to your balance. Never expires, works across every Peakhour product.</p>
    </div>
  );
}

/** The currency the packs are priced in, read from the packs themselves ("USD"), never the visitor's country. */
function currencyList(packs: PeakPack[]): string {
  return [...new Set(packs.map((p) => p.currency.toUpperCase()))].join(" and ");
}
