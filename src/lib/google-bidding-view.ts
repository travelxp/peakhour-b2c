import type {
  GoogleBiddingChoice,
  GoogleBiddingForm,
  GoogleBiddingHistory,
  GoogleBiddingState,
  GoogleBiddingStrategy,
  GoogleChannelType,
} from "@/lib/api/google-ads";
import { formatGoogleMoney } from "@/lib/google-ads-view";
import { fmtNum } from "@/lib/number-format";

/**
 * ★★G-14b — what the Google panel's bidding control SAYS and DECIDES (RMF
 * C.96–C.98, M.96–M.98), kept pure so every sentence and rule is tested
 * (`google-bidding-view.test.ts`). The control is used at create
 * (`google-ads-panel.tsx`) and on each campaign (`google-bidding-dialog.tsx`).
 *
 * Maximize Conversions (Standard), Target CPA and Target ROAS (each Standard
 * or Portfolio). Which a campaign type takes mirrors the api's own rule
 * (peakhour-api `adapters/ads/bidding.ts` `googleMerchantBiddingRefusal`,
 * which quotes Google): Performance Max takes no Portfolio strategy, and a
 * YouTube video (Demand Gen) campaign takes Maximize Conversions and a
 * Standard Target CPA only. The api refuses the same choices, by the same
 * words, if one gets past this.
 *
 * ★THE MERCHANT'S TARGET IS KEPT: fewer than 15 conversions in 30 days is a
 * warning shown beside the target, never a reason the target is not sent.
 */

export type GoogleBiddingPick = "DEFAULT" | GoogleBiddingStrategy;

export const GOOGLE_BIDDING_STRATEGIES: ReadonlyArray<{ value: GoogleBiddingStrategy; label: string; hint: string }> = [
  { value: "MAXIMIZE_CONVERSIONS", label: "Maximize Conversions", hint: "Google bids to get as many conversions as it can for the budget." },
  { value: "TARGET_CPA", label: "Target CPA", hint: "Google bids to get conversions at around the cost per conversion you set." },
  { value: "TARGET_ROAS", label: "Target ROAS", hint: "Google bids to get conversion value at around the return on ad spend you set." },
];

export const GOOGLE_BIDDING_FORMS: ReadonlyArray<{ value: GoogleBiddingForm; label: string; hint: string }> = [
  { value: "standard", label: "Standard", hint: "This campaign's own strategy." },
  { value: "portfolio", label: "Portfolio", hint: "A strategy kept in your Google Ads account's shared library, which other campaigns can join." },
];

/** What a create sends with no choice: Search keeps Google's Maximize Clicks; the other two bid on conversions. */
export function googleDefaultBiddingLabel(type: GoogleChannelType | undefined): string {
  return type === "PERFORMANCE_MAX" || type === "DEMAND_GEN" ? "Maximize Conversions" : "Maximize Clicks";
}

export function googleBiddingStrategyLabel(s: string): string {
  if (s === "MAXIMIZE_CLICKS" || s === "TARGET_SPEND") return "Maximize Clicks";
  // The api's word for a portfolio this account cannot read (a manager account's, or one since removed).
  if (s === "UNREADABLE") return "A strategy this account can't read";
  if (s === "MAXIMIZE_CONVERSION_VALUE") return "Maximize Conversion Value";
  // Google's other names, as words (review round 2): "MANUAL_CPC" is "Manual CPC", not "manual cpc".
  const known = GOOGLE_BIDDING_STRATEGIES.find((x) => x.value === s)?.label;
  if (known) return known;
  return s
    .split("_")
    .map((w) => (["CPC", "CPA", "CPM", "CPV", "ROAS"].includes(w) ? w : w.charAt(0) + w.slice(1).toLowerCase()))
    .join(" ");
}

/** Why a campaign type cannot bid with this strategy and form, or null. The api's rule, in its words. */
export function googleBiddingUnavailable(type: GoogleChannelType | undefined, strategy: GoogleBiddingStrategy, form: GoogleBiddingForm): string | null {
  if (strategy === "MAXIMIZE_CONVERSIONS" && form === "portfolio") {
    return "Maximize Conversions is set as the campaign's own (Standard) strategy. For a Portfolio strategy, choose Target CPA or Target ROAS.";
  }
  if (type === "PERFORMANCE_MAX" && form === "portfolio") {
    return "Google doesn't support Portfolio bidding strategies on Performance Max campaigns. Choose the Standard form.";
  }
  if (type === "DEMAND_GEN") {
    if (strategy === "TARGET_ROAS") return "Target ROAS isn't available here for YouTube video (Demand Gen) campaigns. Choose Maximize Conversions or Target CPA.";
    if (form === "portfolio") return "Portfolio bidding strategies aren't available here for YouTube video (Demand Gen) campaigns. Choose the Standard form.";
  }
  return null;
}

/** Whether the type offers the Portfolio form for any strategy (the form control is hidden when not). */
export function googlePortfolioOffered(type: GoogleChannelType | undefined): boolean {
  return type !== "PERFORMANCE_MAX" && type !== "DEMAND_GEN";
}

/** The strategies a type offers. */
export function googleBiddingStrategiesFor(type: GoogleChannelType | undefined) {
  return GOOGLE_BIDDING_STRATEGIES.filter((s) => googleBiddingUnavailable(type, s.value, "standard") === null);
}

// ── the draft the control edits ──────────────────────────────────────────

/** `target` as typed: an amount for a Target CPA, a PERCENT for a Target ROAS (350 is 350%, Google Ads' own unit). */
export interface GoogleBiddingDraft {
  pick: GoogleBiddingPick;
  form: GoogleBiddingForm;
  target: string;
}
export const EMPTY_BIDDING_DRAFT: GoogleBiddingDraft = { pick: "DEFAULT", form: "standard", target: "" };

/** Google's target ROAS bounds, "between 0.01 and 1000.0, inclusive", as the percent the merchant types. */
export const GOOGLE_ROAS_PERCENT = { min: 1, max: 100_000 } as const;

/**
 * A typed number, or NaN. ".5", "5." and a decimal comma ("12,5") are numbers (review round 1); "1e3" is not.
 * ★A COMMA THAT COULD BE A THOUSANDS SEPARATOR IS NOT GUESSED (review round 2): "1,500" is refused, never read as
 * 1.5, and a comma beside a point is refused too.
 */
function typed(raw: string): number {
  let t = raw.trim();
  if (t.includes(",")) {
    if (t.includes(".") || /^[0-9]{1,3}(,[0-9]{3})+$/.test(t)) return NaN;
    t = t.replace(",", ".");
  }
  return /^([0-9]+\.?[0-9]*|\.[0-9]+)$/.test(t) ? Number(t) : NaN;
}

/**
 * The draft after the strategy is changed. ★THE TARGET IS CLEARED WHEN ITS UNIT CHANGES (review round 1): a Target CPA
 * of 5 is not a 5% ROAS, and a kept number would be sent under the other meaning.
 */
export function googleBiddingWithPick(d: GoogleBiddingDraft, pick: GoogleBiddingPick): GoogleBiddingDraft {
  return pick === d.pick ? d : { ...d, pick, target: "" };
}

/** Why this draft cannot be sent, or null. DEFAULT is allowed only where `allowDefault` (the create form). */
export function googleBiddingProblem(type: GoogleChannelType | undefined, d: GoogleBiddingDraft, allowDefault: boolean): string | null {
  if (d.pick === "DEFAULT") return allowDefault ? null : "Choose a bidding strategy.";
  const form = d.pick === "MAXIMIZE_CONVERSIONS" ? "standard" : d.form;
  const unavailable = googleBiddingUnavailable(type, d.pick, form);
  if (unavailable) return unavailable;
  if (d.pick === "MAXIMIZE_CONVERSIONS") return null;
  const n = typed(d.target);
  if (d.pick === "TARGET_CPA") return Number.isFinite(n) && n > 0 ? null : "Enter the cost per conversion you want, greater than 0.";
  if (!Number.isFinite(n) || n < GOOGLE_ROAS_PERCENT.min || n > GOOGLE_ROAS_PERCENT.max) {
    return `Enter a target ROAS from ${GOOGLE_ROAS_PERCENT.min}% to ${fmtNum(GOOGLE_ROAS_PERCENT.max)}%.`;
  }
  return null;
}

/** The choice the api takes, or undefined for DEFAULT (the create sends no `bidding`). Call after `googleBiddingProblem` is null. */
export function googleBiddingChoiceOf(d: GoogleBiddingDraft): GoogleBiddingChoice | undefined {
  if (d.pick === "DEFAULT") return undefined;
  if (d.pick === "MAXIMIZE_CONVERSIONS") return { strategy: "MAXIMIZE_CONVERSIONS", form: "standard" };
  const n = typed(d.target);
  // ROAS: the typed percent as Google's ratio, exactly (review round 1: 350.5% is 3.505, as checked), to 6 places
  //  so a float's tail is not sent.
  return { strategy: d.pick, form: d.form, target: d.pick === "TARGET_ROAS" ? Number((n / 100).toFixed(6)) : n };
}

/** A ROAS ratio as the percent shown, exactly (review round 2: 3.505 is 350.5%, never rounded to 351). */
export function googleRoasPercent(ratio: number): string {
  return String(Number((ratio * 100).toFixed(4)));
}

const isStrategy = (s: string): s is GoogleBiddingStrategy => GOOGLE_BIDDING_STRATEGIES.some((x) => x.value === s);

/**
 * The draft a campaign's current bidding opens as: its own strategy when it is one of the three, even with no target
 * to show (review round 1: a Target CPA with no readable target opens as Target CPA, not as a switch). ★ANYTHING ELSE
 * OPENS WITH NOTHING PICKED (review round 2): the control never shows a strategy the campaign does not have, and a
 * change is always the merchant's own pick, so Save follows an edit only.
 */
export function googleBiddingDraftOf(state: GoogleBiddingState | undefined): GoogleBiddingDraft {
  if (!state || !isStrategy(state.strategy)) return { ...EMPTY_BIDDING_DRAFT };
  const strategy = state.strategy;
  const held = state.target ?? state.portfolio?.target;
  const target = held === undefined ? "" : strategy === "TARGET_ROAS" ? googleRoasPercent(held) : String(held);
  return { pick: strategy, form: state.form, target };
}

// ── what is said ─────────────────────────────────────────────────────────

/**
 * What the warning says when the history could not be read at all (the request failed). The numbers are peakhour-api's
 * `GOOGLE_MIN_HISTORY_CONVERSIONS` and `GOOGLE_HISTORY_DAYS`, as its own answers carry them (review round 1: one place).
 */
export const GOOGLE_BIDDING_HISTORY_UNREAD: GoogleBiddingHistory = { conversions30d: null, minimum: 15, days: 30 };

/**
 * ★THE "FEWER THAN 15 CONVERSIONS" WARNING, never a refusal: shown when a
 * target strategy is picked and the account's last 30 days had fewer than
 * Google advises, or could not be read. Null otherwise.
 */
export function googleBiddingWarning(pick: GoogleBiddingPick, history: GoogleBiddingHistory | undefined): string | null {
  if (!history || (pick !== "TARGET_CPA" && pick !== "TARGET_ROAS")) return null;
  const kept = "Your target is still used as you set it.";
  if (history.conversions30d === null) {
    return `We couldn't read this account's conversions for the last ${history.days} days, so we can't say whether Google has enough to bid to a target. ${kept}`;
  }
  if (history.conversions30d >= history.minimum) return null;
  const n = Math.round(history.conversions30d * 100) / 100;
  return (
    `This account had ${n} ${n === 1 ? "conversion" : "conversions"} in the last ${history.days} days. Target bidding works best with at least ` +
    `${history.minimum}, so Google may bid unevenly until it has more. ${kept}`
  );
}

/** A campaign's current bidding, in one line. */
export function googleBiddingSentence(state: GoogleBiddingState, currency: string | undefined): string {
  const name = googleBiddingStrategyLabel(state.strategy);
  // A Portfolio's target, wherever the read carries it (review round 2).
  const t = state.target ?? state.portfolio?.target;
  const roas = state.strategy === "TARGET_ROAS" || state.strategy === "MAXIMIZE_CONVERSION_VALUE";
  const cpa = state.strategy === "TARGET_CPA" || state.strategy === "MAXIMIZE_CONVERSIONS";
  const target = t === undefined ? "" : roas ? ` of ${googleRoasPercent(t)}%` : cpa ? ` of ${formatGoogleMoney(t, currency)}` : "";
  if (state.form === "portfolio") {
    const p = state.portfolio;
    const shared = p?.campaigns !== undefined && p.campaigns > 1 ? `, shared with ${p.campaigns - 1} other ${p.campaigns === 2 ? "campaign" : "campaigns"}` : "";
    // Review round 1: a Portfolio Peakhour does not set says it can be switched, as a Standard one does.
    return `${name}${target}, a Portfolio strategy${p?.name ? ` ("${p.name}")` : ""}${shared}.${state.managed ? "" : " Peakhour can switch it to one of the strategies below."}`;
  }
  return `${name}${target}.${state.managed ? "" : " Peakhour can switch it to one of the strategies below."}`;
}

/** After a save: what Google now has. */
export function googleBiddingSavedSentence(choice: GoogleBiddingChoice, changed: boolean): string {
  if (!changed) return "The bidding was already set that way, so nothing changed.";
  return `Bidding set to ${googleBiddingStrategyLabel(choice.strategy)}${choice.form === "portfolio" ? " (Portfolio)" : ""}. Google may take a few days to learn a new strategy.`;
}
