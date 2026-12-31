/**
 * Server-side helper for fetching country-resolved pricing from the
 * peakhour-api `/v1/platform/pricing` endpoint. Used by the marketing
 * /pricing pages and /auth — the last for the Suite trial's length only, not
 * for prices.
 *
 * Country precedence on the API side:
 *   1. `?country=XX` query — passed explicitly when we already know it.
 *   2. Authenticated org subscription — N/A here (these pages are public).
 *   3. Vercel `x-vercel-ip-country` header — set on every request when
 *      deployed; absent in local dev.
 *
 * ⚠ There is NO `"DEFAULT"` sentinel. The route validates the query param
 * against /^[A-Za-z]{2}$/, so `?country=DEFAULT` fails validation and falls
 * through to the header chain — passing it is identical to passing nothing,
 * and the response comes back geo-resolved (from Vercel's egress region, not
 * the visitor's). Callers that pass `"DEFAULT"` do so only to pin a single
 * cache key, and must read ONLY country-independent fields such as
 * `peaksIncluded`. Never read a price off such a response: you would serve
 * every visitor the currency of whichever region happened to fill the cache.
 *
 * To keep the marketing surface fast, we pass the detected country
 * explicitly (read by the caller from `headers()`) AND fall back to
 * letting the API resolve it via its own header chain if the b2c is
 * called from somewhere that didn't pass `country`.
 */

import { unstable_cache as cache } from "next/cache";
import { cache as perRequest } from "react";
import { ApiReadError, createFailureHold } from "@/lib/failure-hold";
import { SERVER_READ_TIMEOUT_MS } from "@/lib/server-read-timeout";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

export interface PricingEntry {
  currency: string;
  monthly: number;
  yearly: number;
  trialDays: number;
  /** Percent off the MONTHLY price from the live campaign (api `cfg_campaigns`,
   *  billing plan D8), or 0. `monthly` stays the list price. Named for the
   *  term, never for one campaign: any campaign fills it. */
  monthlyDiscountPct: number;
  /** The same for the YEARLY price: a campaign can be sold on one term only. */
  yearlyDiscountPct: number;
  /** The label of the campaign behind `monthlyDiscountPct` (`cfg_campaigns.label`,
   *  e.g. "Founding price: Peakhour Suite"), or null. The page shows it in
   *  place of copy of its own (owner, 2026-10-06: offers come from campaigns). */
  monthlyCampaignLabel: string | null;
  /** Months a monthly discount that ends holds for; absent = for life. */
  monthlyDiscountDurationTerms?: number;
  /** The same for yearly, in years. */
  yearlyDiscountDurationTerms?: number;
  /** The same for the YEARLY term, whose campaign may be another one. */
  yearlyCampaignLabel: string | null;
  billingProviderKey: string;
  taxIncluded: boolean;
  gstApplicable: boolean;
  vatApplicable: boolean;
  displayPrefix?: string;
  tagline?: string;
}

/** A cfg_feature granted by a tier, enriched with its catalog display copy. */
export interface ResolvedFeature {
  key: string;
  /** cfg_features.name — the catalog's own display label (source of truth). */
  name: string;
  tagline?: string;
  /** cfg_features.useCases — jobs-to-be-done copy, when the catalog ships it. */
  useCases?: string[];
}

/** A catalog plan as it is listed under one product it composes (e.g. suite). */
export interface ResolvedProductTier {
  key: string;
  name: string;
  tagline?: string;
  description?: string;
  /** cfg_feature keys granted by this tier. */
  features: string[];
  /**
   * The same features enriched with catalog name/tagline, ordered by the
   * catalog's sortOrder. Present from the API; absent on older API responses
   * (the component then falls back to `features` + `featureLabel`).
   */
  featureDetails?: ResolvedFeature[];
  limits: Record<string, number | undefined>;
  highlightAsRecommended: boolean;
  version: number;
  pricing: PricingEntry;
  /** Included free Peaks/month for this tier (undefined = none/unlimited). */
  peaksIncluded?: number;
  /** Integration keys this tier unlocks (present on newer API responses). */
  allowedIntegrations?: string[];
}

/** A delivery channel available in this env, with its purchase path. */
export interface ResolvedChannel {
  key: string;
  status: string;
  purchaseMode: string;
}

/** A product (module) with the catalog plans that compose it (e.g. Commerce: [suite, agency, enterprise]). */
export interface ResolvedProduct {
  key: string;
  name: string;
  tagline?: string;
  pillar: string;
  status: string;
  /** Delivery channels available in this env (in_development/hidden suppressed
   *  in prod), each with its per-channel status + purchase path. */
  channels?: ResolvedChannel[];
  tiers: ResolvedProductTier[];
}

export interface PricingResponse {
  country: string;
  /** Products, each with the plans that compose it (env-gated: empty in prod when a product is in_development). */
  products: ResolvedProduct[];
}

const pricingHold = createFailureHold(SERVER_READ_TIMEOUT_MS);

/**
 * Cached server fetch — pricing changes infrequently (every supersede
 * via the CMS FormWizard), so a 5-minute revalidate window is plenty.
 * Cache key includes the country so an IN visitor and a US visitor
 * don't share each other's pricing.
 */
async function fetchPricingOrThrow(country: string): Promise<PricingResponse> {
  // Entered only on a cache miss or refresh, so a hold never hides a cached value.
  return pricingHold(country, async () => {
    // ★THROWS on any failure, as `lib/catalog` does (2026-12-31 audit): returning
    // null here let the cache below keep one bad response, and the page had no
    // prices for 5 minutes.
    const res = await fetch(
      `${API_URL}/v1/platform/pricing?country=${encodeURIComponent(country)}`,
      { next: { revalidate: 300, tags: ["platform-pricing"] }, signal: AbortSignal.timeout(SERVER_READ_TIMEOUT_MS) },
    );
    if (!res.ok) throw new ApiReadError("pricing", res.status);
    const json = (await res.json()) as { ok?: boolean; data?: PricingResponse };
    if (!json.ok || !json.data) throw new Error("pricing malformed response");
    // Normalise: API before this PR omits `products` — default to empty array.
    return { ...json.data, products: json.data.products ?? [] };
  });
}

/** The visitor's country for a pricing read: the edge geo header when it is a
 *  two-letter code, else the pinned "DEFAULT" key (see the note above). One
 *  copy, so /pricing and /shopify cannot quote two currencies to one visitor. */
export function countryFromHeader(header: string | null): string {
  return header && /^[A-Za-z]{2}$/.test(header) ? header.toUpperCase() : "DEFAULT";
}

/**
 * The country a pricing page quotes: an explicit `?country=XX` (the visitor's
 * own correction of a wrong geo: VPN, travel) beats the edge geo header, which
 * beats the pinned "DEFAULT" key. The query is validated exactly as the header
 * is (two letters A-Z, uppercased) and an invalid one is ignored, not
 * trusted. ★ONE FUNCTION FOR /pricing AND /shopify, so one visitor can never
 * be quoted two currencies by the two pages.
 */
export function resolveCountry(
  query: string | string[] | undefined,
  header: string | null,
): string {
  const q = Array.isArray(query) ? query[0] : query;
  if (typeof q === "string" && /^[A-Za-z]{2}$/.test(q)) return q.toUpperCase();
  return countryFromHeader(header);
}

/** True when the visitor chose the country (a valid `?country=`), so links
 *  between the pricing pages carry the choice and a geo-detected visitor's
 *  URLs stay clean. */
export function hasCountryOverride(query: string | string[] | undefined): boolean {
  const q = Array.isArray(query) ? query[0] : query;
  return typeof q === "string" && /^[A-Za-z]{2}$/.test(q);
}

/** `href` with `?country=XX` carried (before any #fragment). */
export function withCountry(href: string, country: string | null): string {
  if (!country) return href;
  const hash = href.indexOf("#");
  const path = hash === -1 ? href : href.slice(0, hash);
  const frag = hash === -1 ? "" : href.slice(hash);
  return `${path}${path.includes("?") ? "&" : "?"}country=${encodeURIComponent(country)}${frag}`;
}

/** The markets that have their own price row, for the country switcher. The
 *  Eurozone is represented by Germany; "ZZ" selects the USD fallback. The
 *  prices themselves are data and live in the API, not here. */
export const PRICE_MARKETS: ReadonlyArray<{ code: string; label: string }> = [
  { code: "IN", label: "India (INR)" },
  { code: "US", label: "United States (USD)" },
  { code: "GB", label: "United Kingdom (GBP)" },
  { code: "DE", label: "Eurozone (EUR)" },
  { code: "CA", label: "Canada (CAD)" },
  { code: "AU", label: "Australia (AUD)" },
  { code: "NZ", label: "New Zealand (NZD)" },
  { code: "AE", label: "United Arab Emirates (AED)" },
  { code: "SG", label: "Singapore (SGD)" },
  { code: "SA", label: "Saudi Arabia (SAR)" },
  { code: "BR", label: "Brazil (BRL)" },
  { code: "ZZ", label: "Other (USD)" },
];

/** What a page says when the API returned no Suite price. Honest, and true of
 *  every product the catalogue marks live. */
export const PRICE_AT_SIGNUP = "You'll see your price for your country at sign-up.";

/** The badge on a module in the /pricing hero list: "Included" where Suite
 *  composes it, "Soon" where Suite is listed without it, and NO badge when no
 *  Suite came back at all (the catalogue said nothing about any module, and
 *  "Soon" on a live product is false). */
export function moduleBadge(hasSuite: boolean, included: boolean): "Included" | "Soon" | null {
  if (!hasSuite) return null;
  return included ? "Included" : "Soon";
}

/** How the quoted price treats tax, in the words the page prints. One pure
 *  decision from the entry's own flags. */
export function taxLabel(p: Pick<PricingEntry, "taxIncluded" | "gstApplicable" | "vatApplicable">): string {
  if (p.gstApplicable && p.taxIncluded) return "incl. GST";
  if (p.vatApplicable && p.taxIncluded) return "incl. VAT";
  if (p.vatApplicable) return "VAT added at checkout";
  if (p.taxIncluded) return "incl. tax";
  return "plus applicable tax";
}

/** The English name of a region code, or null when Intl does not know it. */
function regionName(code: string): string | null {
  try {
    const name = new Intl.DisplayNames(["en"], { type: "region" }).of(code);
    return name && name !== code && name !== "Unknown Region" ? name : null;
  } catch {
    return null;
  }
}

/** The country the price row is for, named, or null for the "DEFAULT" key and
 *  for a code the API fell back to USD for: naming the visitor's country there
 *  would claim a price row it does not have. */
export function pricedCountryName(p: PricingEntry, country: string): string | null {
  const own = country !== "DEFAULT" && (p.currency !== "USD" || country === "US");
  return own ? regionName(country) : null;
}

/** "Prices for India in INR · incl. GST", or "Prices in USD · plus applicable
 *  tax" where no country can be named. */
export function priceScopeLine(p: PricingEntry, country: string): string {
  const name = pricedCountryName(p, country);
  const head = name ? `Prices for ${name} in ${p.currency}` : `Prices in ${p.currency}`;
  return `${head} · ${taxLabel(p)}`;
}

/** The switcher's selected value: the country when it has its own row, "ZZ"
 *  for the USD fallback. */
export function marketSelection(p: PricingEntry, country: string): string {
  const own = country !== "DEFAULT" && (p.currency !== "USD" || country === "US");
  if (!own) return "ZZ";
  const eurozone = p.currency === "EUR";
  return eurozone && !PRICE_MARKETS.some((m) => m.code === country) ? "DE" : country;
}

const getCachedPricing = cache(
  fetchPricingOrThrow,
  ["platform-pricing"],
  // Tag-based revalidate — pricing surfaces use this so a future
  // /v1/cms/plans supersede can invalidate via revalidateTag().
  { revalidate: 300, tags: ["platform-pricing"] },
);

/** The country's prices, or `null` when they could not be read. Only a good
 *  response is cached; after two failed reads in a row the API is left alone
 *  for `FAILURE_HOLD_MS` (`lib/failure-hold`).
 *  ★`perRequest`: the page and the Header share one read. */
export const getPricing = perRequest(async (country: string): Promise<PricingResponse | null> => {
  if (!API_URL) return null;
  try {
    return await getCachedPricing(country);
  } catch {
    return null;
  }
});

/**
 * Format a pricing entry as "₹3,499" or "$49" — leans on the entry's
 * `displayPrefix` for the currency symbol so the API stays in charge
 * of i18n strings rather than the b2c hardcoding rupee vs dollar.
 *
 * Enterprise ships `monthly: 0` (sales-led, "Contact sales"); the caller
 * renders that in place of a price.
 */
export function formatMonthly(p: PricingEntry): string {
  if (p.monthly === 0) return `${p.displayPrefix ?? ""}0`;
  return `${p.displayPrefix ?? ""}${formatNumber(p.monthly)}`;
}

export function formatYearly(p: PricingEntry): string {
  if (p.yearly === 0) return `${p.displayPrefix ?? ""}0`;
  return `${p.displayPrefix ?? ""}${formatNumber(p.yearly)}`;
}

/* ── The campaign offer ─────────────────────────────────────────────────── */

/**
 * An offer is a CAMPAIGN (billing plan D8): `/v1/platform/pricing` reports
 * each term's percent and label from the api's campaign resolver — the same
 * resolver web checkout and Shopify subscribe charge by, so this page and the
 * charge cannot disagree. The api reports only discounts the web checkout
 * honours (for life, or ending where the payment provider can end them, with
 * the length), and floors exactly as `applyDiscount`.
 *
 * ★NAMED FOR THE TERM, NEVER FOR ONE CAMPAIGN (owner, 2026-10-06: offers come
 * from campaigns and are never hard-coded). These were `hasFoundingOffer` and
 * `formatFoundingMonthly`, although any campaign fills them; what the page
 * calls the offer is the campaign's own `label`.
 *
 * ★EACH TERM HAS ITS OWN PERCENT AND LABEL. A campaign can be sold on monthly
 * or yearly terms only; the yearly price reads `yearlyDiscountPct`, never the
 * monthly one.
 */
export function hasMonthlyOffer(p: PricingEntry): boolean {
  return p.monthlyDiscountPct > 0 && p.monthlyDiscountPct < 100 && p.monthly > 0;
}

/** Is an offer live on the YEARLY price? Its own percent, its own price. */
export function hasYearlyOffer(p: PricingEntry): boolean {
  return p.yearlyDiscountPct > 0 && p.yearlyDiscountPct < 100 && p.yearly > 0;
}

/**
 * The discounted amount, floored to a whole unit of currency.
 *
 * Every price in this catalog is quoted in whole units (₹4,999, $59), so a
 * rendered "₹2,499.50" would be a price no invoice will ever show. Something
 * has to round.
 *
 * ★AND FLOOR IS NOT THE CONSERVATIVE CHOICE — an earlier version of this
 * comment claimed it was, which was backwards and worth correcting rather than
 * deleting. Flooring displays the LOWEST candidate, so if the gateway ever
 * rounds to nearest it charges ₹2,500 against a page promising ₹2,499. The
 * safe-by-construction fix is not a rounding rule here, it is a list price
 * that halves cleanly: ₹4,999 × 50% = 2499.5 is the only reason any of this
 * arithmetic is load-bearing.
 *
 * Floor is chosen because ₹2,499 is the price the owner set out to offer and
 * the one the catalog's 50% is reverse-engineered from. The obligation that
 * follows is on the server: whatever computes the charge MUST floor too, and
 * it does — the api's `discountedAmount` floors identically.
 */
function applyDiscount(amount: number, pct: number): number {
  return Math.floor((amount * (100 - pct)) / 100);
}

/** The monthly price with the monthly term's campaign taken off. */
export function offerMonthly(p: PricingEntry): number {
  return applyDiscount(p.monthly, p.monthlyDiscountPct);
}

/** The yearly price with the yearly term's campaign taken off. */
export function offerYearly(p: PricingEntry): number {
  return applyDiscount(p.yearly, p.yearlyDiscountPct);
}

/** "₹2,499" — the offer's monthly price, formatted like every other price. */
export function formatOfferMonthly(p: PricingEntry): string {
  return `${p.displayPrefix ?? ""}${formatNumber(offerMonthly(p))}`;
}

export function formatOfferYearly(p: PricingEntry): string {
  return `${p.displayPrefix ?? ""}${formatNumber(offerYearly(p))}`;
}

/** "For your first 3 months, then £19 a month.": what a discount that ends is said as beside its price. Null for one for life, or none. */
export function endingLine(p: PricingEntry, term: "monthly" | "yearly"): string | null {
  const terms = term === "monthly" ? p.monthlyDiscountDurationTerms : p.yearlyDiscountDurationTerms;
  if (!terms || !(term === "monthly" ? hasMonthlyOffer(p) : hasYearlyOffer(p))) return null;
  const unit = term === "monthly" ? "month" : "year";
  const then = term === "monthly" ? formatMonthly(p) : formatYearly(p);
  return `For your first ${terms === 1 ? unit : `${terms} ${unit}s`}, then ${then} a ${unit}.`;
}

/** A campaign label worth printing: trimmed, or null for none or a blank one. */
function shownLabel(label: string | null | undefined): string | null {
  return typeof label === "string" && label.trim() !== "" ? label.trim() : null;
}

/** The label of the campaign on each term, or null where that term has no
 *  offer: a label is said only beside the percent it explains. */
export function offerLabels(p: PricingEntry): { monthly: string | null; yearly: string | null } {
  return {
    monthly: hasMonthlyOffer(p) ? shownLabel(p.monthlyCampaignLabel) : null,
    yearly: hasYearlyOffer(p) ? shownLabel(p.yearlyCampaignLabel) : null,
  };
}

/** "<label> · <what>", or `what` alone when the campaign has no label. */
function withLabel(label: string | null, what: string): string {
  return label ? `${label} · ${what}` : what;
}

/**
 * The offer badge: the campaign's OWN label and each term's percent, or null
 * when neither term has an offer (review R1: a monthly-only badge sat beside a
 * yearly price discounted by another percent).
 *
 * ★THE NAME IS THE CAMPAIGN'S, never the page's ("Founding price: Peakhour
 * Suite · 50% off"). It said "Launch offer" for every campaign, which is copy
 * no campaign wrote. A term whose campaign has no label says its percent
 * alone, and two terms sold by two campaigns are each named by their own.
 */
export function offerBadge(p: PricingEntry): string | null {
  const m = hasMonthlyOffer(p) ? p.monthlyDiscountPct : 0;
  const y = hasYearlyOffer(p) ? p.yearlyDiscountPct : 0;
  if (!m && !y) return null;
  const labels = offerLabels(p);
  if (m && y) {
    if (labels.monthly === labels.yearly) {
      return withLabel(labels.monthly, m === y ? `${m}% off` : `${m}% off monthly, ${y}% yearly`);
    }
    return `${withLabel(labels.monthly, `${m}% off monthly`)}; ${withLabel(labels.yearly, `${y}% off yearly`)}`;
  }
  return m ? withLabel(labels.monthly, `${m}% off monthly`) : withLabel(labels.yearly, `${y}% off yearly`);
}

/**
 * The yearly price line every card renders: the price charged, and the list
 * price to strike through beside it when the YEARLY term has its own offer
 * (`list` null otherwise), and `offer`: that offer as the badge says it, the
 * campaign's label beside its percent and term ("Agency launch · 20% off yearly"; the
 * term, because the Agency card also sells quarterly, which this offer does not
 * cover), or null
 * without an offer. Never the label alone: a name is said only beside the
 * percent it explains (review R1 on b2c#594). Null when there is no yearly
 * price at all. One helper, so the Suite card and the plan cards cannot read
 * the term two ways.
 */
export function yearlyPrice(
  p: PricingEntry,
): { price: string; list: string | null; offer: string | null; ends: string | null } | null {
  if (!(p.yearly > 0)) return null;
  return hasYearlyOffer(p)
    ? {
        price: formatOfferYearly(p),
        list: formatYearly(p),
        offer: withLabel(offerLabels(p).yearly, `${p.yearlyDiscountPct}% off yearly`),
        ends: endingLine(p, "yearly"),
      }
    : { price: formatYearly(p), list: null, offer: null, ends: null };
}

/**
 * The plans the catalog sells (billing plan D19): Peakhour Suite, Agency and
 * Enterprise, each a `cfg_plans` row that composes every module. The resolver
 * surfaces each as a tier *under every product it lists*, keyed by the bare
 * plan key.
 *
 * ★THERE IS NO PER-PRODUCT TIER ANY MORE. The per-module Free and Pro plans
 * (`commerce_assistant.free` / `.paid` and the rest) are scrapped, so the
 * helpers that picked a module's own free or paid tier went with them, and
 * migration 394 (P4.5) deleted the rows.
 */
export const BUNDLE_PLAN_KEY_LIST = ["agency", "enterprise", "suite"] as const;

/** A catalog plan's key, derived from the list so the two cannot drift. */
export type BundlePlanKey = (typeof BUNDLE_PLAN_KEY_LIST)[number];

/**
 * How a new account's first business starts (D19; once per person, P3.1d): a
 * Peakhour Suite trial of Suite's own
 * `trialDays`. Null when this environment sells no Suite, or sells it with no
 * trial, so a caller never promises a trial the catalog does not give.
 *
 * ★THE ONE RULE FOR A TRIAL PROMISE (official review R1 on b2c#591): /auth and
 * /pricing both read it, and null is never replaced by a number. /auth once
 * did (`?? 14`, a "pricing API unreachable" fallback), so an environment that
 * sells no Suite trial, on purpose, was promised "free for your first 14
 * days" there while /pricing promised nothing. An unreachable pricing API
 * promises nothing either: a degraded page says less, never a guess.
 */
export function suiteTrialDays(pricing: PricingResponse | null): number | null {
  const days = findBundleTier(pricing, "suite")?.pricing.trialDays;
  return typeof days === "number" && days > 0 ? days : null;
}

/**
 * The Suite trial for a marketing page that states no price (the homepage,
 * the module pages, /how-it-works, /peaks, the header): one cached read under
 * the pinned "DEFAULT" key /auth uses, reading only `trialDays` (owner rule
 * 2026-10-06, `lib/trial-copy`). Null when the catalog gives no trial or the
 * api is unreachable: the page then promises none.
 */
export async function marketingTrialDays(): Promise<number | null> {
  return suiteTrialDays(await getPricing("DEFAULT"));
}

/** The Suite card's signup button: the trial it starts, when the catalog
 *  gives one (D19: a new account's first business starts on a Suite trial,
 *  once per person, P3.1d). */
export function suiteCtaLabel(trialDays: number): string {
  return trialDays > 0 ? `Start your ${trialDays}-day free trial` : "Get Peakhour Suite";
}

/**
 * The Agency card's price. Agency is sold QUARTERLY and YEARLY, never monthly
 * (D5: RBI's cap on OTP-free recurring debits), so its monthly figure is a
 * price nobody is charged and is never shown. The public pricing entry carries
 * the yearly price (the quarterly one is priced at checkout), so the card
 * quotes the year, with the list price struck through under a yearly campaign.
 * Null without an Agency row or a yearly price: the card then says it is priced
 * at checkout rather than inventing a figure.
 */
export function agencyCardPrice(
  agency: ResolvedProductTier | undefined,
): { price: string; list: string | null; offer: string | null; ends: string | null; per: string } | null {
  const y = agency ? yearlyPrice(agency.pricing) : null;
  return y ? { ...y, per: "/ year per business, or billed quarterly" } : null;
}

/**
 * Grouping separators for every number on the pricing surface — prices and
 * Peaks alike.
 *
 * The locale is pinned rather than left to `toLocaleString()`'s default,
 * which on the server is the host's ICU locale (LANG/LC_ALL) and so varies
 * between a laptop, CI and Vercel. Pinning also keeps one card internally
 * consistent: prices and Peaks used to run through different code paths, so
 * an en-IN host rendered "₹2,49,999" beside "100,000" — Indian grouping for
 * the price, Western for the allowance.
 *
 * en-US (not en-IN) because the surface is priced for a global audience and
 * quotes USD alongside INR; revisit alongside real localisation, at which
 * point this should take the active locale rather than a constant.
 */
const NUMBER_LOCALE = "en-US";

export function formatNumber(value: number): string {
  return value.toLocaleString(NUMBER_LOCALE);
}

/** Peaks amounts. Alias of formatNumber — named for the call sites so the
 *  intent reads at a glance. */
export const formatPeaks = formatNumber;

/**
 * The bundle tier as it is offered FOR ONE PRODUCT — or undefined.
 *
 * ★★THE PER-PRODUCT ANSWER, NOT THE GLOBAL ONE, AND THE DIFFERENCE IS WHETHER
 * THE PLAN ACTUALLY GRANTS THE MODULE. The resolver groups a bundle under every
 * product its `products[]` composes, so its presence in `product.tiers` IS the
 * statement "this plan includes this module". `findBundleTier` answers a
 * different question — "does a Suite row exist anywhere in this response" — and
 * gating that on the module being SERVED still conflates the two: Suite's
 * `products` was copied from the Agency row (mongodb migration 258) and that
 * list has drifted from the served set before.
 *
 * A served-but-not-composed module rendered "Peakhour X is part of Peakhour
 * Suite" above a Suite price card with zero bullets, every highlight having
 * been filtered out as not-granted. peakhour-api's equivalent surface uses
 * exactly this lookup (`feature-matrix.ts`), and so should this one.
 */
export function productBundleTier(
  product: ResolvedProduct | undefined,
  key: BundlePlanKey,
): ResolvedProductTier | undefined {
  return product?.tiers.find((t) => t.key === key);
}

/**
 * Find a catalog plan (Suite/Agency/Enterprise) anywhere in the response — the
 * first product that composes it wins, and carries the canonical price and
 * Peaks allowance (identical across products). Use it to answer "does this
 * environment sell Suite at all"; for "does Suite include THIS module", use
 * `productBundleTier`. Undefined when the plan is not publicly listed here.
 */
export function findBundleTier(
  pricing: PricingResponse | null,
  key: BundlePlanKey,
): ResolvedProductTier | undefined {
  if (!pricing) return undefined;
  for (const product of pricing.products) {
    const match = product.tiers.find((t) => t.key === key);
    if (match) return match;
  }
  return undefined;
}

/** All products under a given pillar. `pillar` isn't guaranteed 1:1 with a
 *  product (future pillars may span several), so callers group, not `.find`. */
export function pillarProducts(
  pricing: PricingResponse | null,
  pillar: string,
): ResolvedProduct[] {
  return (pricing?.products ?? []).filter((p) => p.pillar === pillar);
}

/**
 * Display labels for cfg_feature keys (the billing page's "Features included").
 * Keyed by the feature key stored in cfg_features / cfg_plans.features[].
 * Kept client-side so marketing can tune copy without a DB write.
 *
 * Keys are stored under the platform-agnostic `commerce.<leaf>` form. The
 * catalog namespaces commerce features per platform — Shopify ships them
 * un-namespaced (`commerce.assistant`, migration 053) while WooCommerce ships
 * them platform-scoped (`commerce.woocommerce.assistant`, migration 054).
 * `featureLabel()` collapses the platform segment so a single entry covers both.
 */
export const FEATURE_LABELS: Record<string, string> = {
  "commerce.product_descriptions": "AI product descriptions",
  "commerce.assistant": "Live AI commerce assistant",
  "commerce.catalog_sync": "Automatic catalog sync",
  "commerce.whatsapp": "WhatsApp shopping channel",
  "commerce.in_app_assistant": "In-app product assistant",
  "commerce.multilingual": "Multilingual replies (inc. Hinglish)",
  "commerce.insights_network": "Insights Network access",
  "commerce.inventory": "Inventory intelligence",
  "commerce.smart_rails": "Self-updating product showcases",
  "commerce.brand_voice": "Brand-voice recommendations",
  "commerce.campaigns": "Daily campaign recommendations",
  "commerce.autopilot": "Autopilot",
  // Content pillar (content_studio — Scout / Peakhour Content). Fallback labels
  // for when the API response omits `featureDetails`; the catalog's own
  // cfg_features.name is preferred when present.
  "content.ai_draft": "AI article drafts",
  "content.autonomous_publish": "Autonomous publishing",
  "content.meta_sync": "AI SEO meta (Yoast / Rank Math / SEOPress)",
  "content.aeo_audit": "Answer-Engine (AEO) audit",
  "content.schema": "Structured data (schema)",
  "content.internal_links": "Internal link suggestions",
  "content.refresh": "Automatic content refresh",
  "content.brand_voice": "Brand-voice learning",
  "content.insights_lens": "Content Insights",
};

/** Platform segments that may sit between the category and the feature leaf. */
const PLATFORM_SEGMENTS = new Set(["shopify", "woocommerce"]);

/**
 * The platform-agnostic form of a feature key —
 * `commerce.woocommerce.assistant` → `commerce.assistant`, everything else
 * unchanged.
 *
 * Exported because it is an IDENTITY, not a formatting detail: two keys that
 * collapse to the same canonical form are the same capability wearing two
 * connector badges, and every surface that keys a map, a set or a comparison
 * row off a feature has to agree on that or it renders the same row twice.
 */
export function canonicalFeatureKey(key: string): string {
  const parts = key.split(".");
  if (parts.length >= 3 && PLATFORM_SEGMENTS.has(parts[1])) {
    return [parts[0], ...parts.slice(2)].join(".");
  }
  return key;
}

/**
 * Resolve a cfg_feature key to a human-readable label, platform-namespace
 * agnostic. Tries an exact match, then collapses a platform segment
 * (`commerce.woocommerce.assistant` → `commerce.assistant`), and finally falls
 * back to a humanized leaf token so an unmapped key never renders raw.
 */
export function featureLabel(key: string): string {
  if (FEATURE_LABELS[key]) return FEATURE_LABELS[key];

  const collapsed = canonicalFeatureKey(key);
  if (collapsed !== key && FEATURE_LABELS[collapsed]) return FEATURE_LABELS[collapsed];

  const parts = key.split(".");
  const leaf = parts[parts.length - 1] ?? key;
  return leaf
    .split("_")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");
}
