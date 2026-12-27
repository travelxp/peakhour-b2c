import type { PlatformSignupMode } from "./catalog";

/**
 * Every marketing sentence that promises a trial, derived from the catalog.
 *
 * ── OWNER RULE, 2026-10-06 (official review R2 on b2c#591) ──────────────────
 *
 * Offers come from CAMPAIGNS (D8: the one campaign resolver prices every
 * surface, and `/v1/platform/pricing` carries the campaign price and
 * discount), and the Suite trial's length comes from the plan's `trialDays`.
 * So no surface hard-codes "free trial", "no credit card", "X% off" or a
 * founding price: each is said only when the pricing payload backs it.
 *
 *   - The trial: `suiteTrialDays(pricing)` (number, or null for no trial),
 *     asked through `hasTrial`. "No credit card" belongs to the trial (the
 *     signup trial collects none, D19; without one a business pays first),
 *     so it is said only beside it.
 *   - A discount: only the payload's own (`hasMonthlyOffer`, `offerBadge` in
 *     `lib/pricing`), on the surfaces that read a price.
 *   - Static metadata, which cannot fetch, promises neither.
 *
 * Server pages read the trial with `marketingTrialDays` (one cached
 * `/v1/platform/pricing` read, as /auth does) and pass it to these helpers.
 *
 * ★WHO GETS THE TRIAL (billing plan D19 and P3.1d, owner answer 2: one trial
 * only). A new account's FIRST business, once per person: a business added to
 * an account, and a later account the same person opens, pay first. So no
 * sentence here says "every business" or "every new business" starts on a
 * trial. The signed-in surfaces never read this file: the
 * picker promises a trial only when the api's `trialApplies` says so, and the
 * Shopify app only when the api's `trialDays` does.
 */

/**
 * ★THE PROMISE NO COPY MAKES (P3.1d; D19): that every (or each, or any new)
 * business, account, store or workspace starts on, gets, comes with,
 * includes or is a trial or something free, in one clause (no period, comma,
 * semicolon or colon between: review R2, so "Every business gets one Peaks
 * wallet, and you can start free" is not read as the promise). A denial ("no
 * free tier") is not the promise either (review R3). The trial is a new
 * account's first business's, once per person. One pattern, read by the copy
 * tests and by the source and i18n scan (`no-retired-plan-names.test.ts`).
 */
export const EVERY_BUSINESS_TRIAL_PROMISE =
  /\b(?:every|each|all|any)\s+(?:your\s+)?(?:new\s+)?(?:business(?:es)?|accounts?|stores?|workspaces?)\b[^.,;:]{0,40}?\b(?:starts?|gets?|begins?|comes?|includes?|is|are)\b[^.,;:]{0,60}?\b(?<!\bno )(?:trials?|free)\b/i;

/**
 * ★WHEN THE TRIAL STARTS (owner decision 2026-11-16, read from the database: dev and prod agree). The Suite plan grants
 * a trial in every country, but the platform stage is `coming_soon` with `signupMode` "waitlist_only", so the trial
 * begins when a person is APPROVED, not today. Wording follows the two facts, both from the catalog and never typed:
 *   - an open door with a trial  -> "now": "Start your 14-day free trial";
 *   - a gated door with a trial  -> "on_approval": "When you're approved, your first business starts with a 14-day free trial";
 *   - no trial, or a closed door -> "none": no trial line at all.
 */
/**
 * The signup mode as the catalog gave it, or null/undefined when it could not be read (the API is down). ★FAIL CLOSED:
 * an unknown door promises no trial. There is deliberately no default, so a caller that forgets the mode does not compile.
 */
export type SignupModeInput = PlatformSignupMode | null | undefined;

export type TrialStart = "now" | "on_approval" | "none";

export function trialStart(mode: SignupModeInput, trialDays: number | null | undefined): TrialStart {
  if (!hasTrial(trialDays)) return "none";
  if (mode === "open") return "now";
  if (mode === "waitlist_only" || mode === "invite_only") return "on_approval";
  return "none";
}

/** The sentence for a trial that starts on approval; the same words wherever a page needs one. */
export const approvedTrialSentence = (trialDays: number) => `When you’re approved, your first business starts with a ${trialDays}-day free trial.`;

/** The sentence that says when the first business's trial starts, for a page that gives it one line; null without a trial or an open/gated door. */
export function trialStartSentence(mode: SignupModeInput, trialDays: number | null | undefined): string | null {
  const when = trialStart(mode, trialDays);
  if (when === "none") return null;
  return when === "now" ? `Your first business starts with a ${trialDays}-day free trial.` : approvedTrialSentence(trialDays as number);
}

/** Whether a trial may be promised: `suiteTrialDays` served a length. */
export function hasTrial(trialDays: number | null | undefined): trialDays is number {
  return typeof trialDays === "number" && trialDays > 0;
}

/** The signup button when signups are open: the trial it starts, or a plain
 *  start when the catalog gives none (`signupCta`, the header, /peaks). */
export function trialCtaLabel(trialDays: number | null): string {
  return hasTrial(trialDays) ? "Start free trial" : "Get started";
}

/** The one-line trial note under a CTA ("14-day free trial · No credit
 *  card"), or null: no trial, no line. */
export function trialNote(trialDays: number | null, mode: SignupModeInput): string | null {
  const when = trialStart(mode, trialDays);
  if (when === "none") return null;
  return when === "now" ? `${trialDays}-day free trial · No credit card` : `${trialDays}-day free trial once approved · No credit card`;
}

/** The homepage's announcement bar, or null (the bar is not rendered). */
export function announcementBar(trialDays: number | null, mode: SignupModeInput): { lead: string; tail: string } | null {
  const when = trialStart(mode, trialDays);
  if (when === "none") return null;
  if (when === "on_approval") {
    return { lead: approvedTrialSentence(trialDays as number), tail: `No credit card required. ${mode === "invite_only" ? "Request an invite" : "Join the waitlist"} to get in line.` };
  }
  return {
    lead: `Try every module free for ${trialDays} days — no credit card required.`,
    tail: "One plan keeps all five on when your trial ends.",
  };
}

/** The homepage's "start → keep going" panel: its eyebrow, lede and points. */
export function startPanel(trialDays: number | null, mode: SignupModeInput): {
  eyebrow: string;
  lede: string;
  points: ReadonlyArray<{ title: string; detail: string }>;
} {
  const peaks = {
    title: "One AI currency across every product",
    detail:
      "Peaks pay for the AI work across Peakhour, giving you one simple way to manage AI usage across your business.",
  };
  if (trialStart(mode, trialDays) === "on_approval") {
    return {
      eyebrow: `${mode === "invite_only" ? "Request an invite" : "Join the waitlist"}. Scale when you’re ready.`,
      lede: `When you’re approved, your first business starts with a ${trialDays}-day free trial of everything Peakhour does. Keep going on Peakhour Suite when your trial ends, or on Agency when you run many businesses.`,
      points: [
        { title: "Get in line", detail: `${mode === "invite_only" ? "Request an invite" : "Join the waitlist"}. We email your sign-in link when you are approved.` },
        {
          title: "Keep going on one plan",
          detail: "When your trial ends, Peakhour Suite keeps everything on for one monthly or yearly price. Running many businesses? Agency covers them all.",
        },
        peaks,
      ],
    };
  }
  if (trialStart(mode, trialDays) === "now") {
    return {
      eyebrow: "Try it free. Scale when you’re ready.",
      lede: `Start with a ${trialDays}-day free trial of everything Peakhour does. Connect your business, explore every product, and see real value before you buy. Keep going on Peakhour Suite when your trial ends, or on Agency when you run many businesses.`,
      points: [
        {
          title: "Start in minutes",
          detail: `No credit card required. Connect your business and start your ${trialDays}-day Peakhour Suite trial.`,
        },
        {
          title: "Keep going on one plan",
          detail:
            "When your trial ends, Peakhour Suite keeps everything on for one monthly or yearly price. Running many businesses? Agency covers them all.",
        },
        peaks,
      ],
    };
  }
  return {
    eyebrow: "One plan. Scale when you’re ready.",
    lede: "Connect your business and run every product on one plan: Peakhour Suite, or Agency when you run many businesses.",
    points: [
      { title: "Start in minutes", detail: "Connect your business and choose the plan that fits." },
      {
        title: "Everything on one plan",
        detail:
          "Peakhour Suite keeps everything on for one monthly or yearly price. Running many businesses? Agency covers them all.",
      },
      peaks,
    ],
  };
}

/** The pricing hub's hero sentence about the trial, or null without one.
 *  ★The first business, once per person (D19, P3.1d): never "every
 *  business". The page places it (review R2: no separator in the copy). */
export function pricingHeroTrial(trialDays: number | null, mode: SignupModeInput): string | null {
  const when = trialStart(mode, trialDays);
  if (when === "none") return null;
  return `${when === "now" ? "Your first business starts" : "When you’re approved, your first business starts"} with a free ${trialDays}-day trial of all of it, one trial per person.`;
}

/** The pricing FAQ's trial entry: how the trial works, or, without one, how
 *  a business starts. ★Who gets it (D19, P3.1d): a new account's first
 *  business, once per person; an added business, or another account the same
 *  person opens, pays first. */
export function trialFaq(trialDays: number | null, mode: SignupModeInput): { q: string; a: string } {
  const after =
    "buy Peakhour Suite (monthly or yearly) or Agency (quarterly or yearly) to keep going; until you do, your business has no plan and Peakhour pauses.";
  const starts = trialStart(mode, trialDays) === "on_approval" ? "When you’re approved, your first business starts" : "Your first business starts";
  return trialStart(mode, trialDays) !== "none"
    ? {
        q: "How does the free trial work?",
        a: `${starts} on a ${trialDays}-day Peakhour Suite trial — everything Peakhour does, no card. It is one trial per person: a business you add, or one in another account you open, pays from the start. When the trial ends, ${after}`,
      }
    : {
        q: "How do I start?",
        a: "Buy Peakhour Suite (monthly or yearly) or Agency (quarterly or yearly) for your business. Until a plan covers it, your business has no plan and Peakhour pauses.",
      };
}
