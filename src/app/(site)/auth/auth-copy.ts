import { trialNote, type SignupModeInput } from "@/lib/trial-copy";

/**
 * The words on /auth that are not the form: the panel beside it, and the ticks under the button.
 *
 * ★THE PANEL IS THE FIVE PRODUCTS (owner, 2026-12-28), with the homepage's names, artwork and status, so the step from the
 * website to sign-in reads as one place. It used to list areas of work ("Publish", "Sell", "Merchandise") the site no
 * longer uses.
 * Commerce leads and its line names Shopify: that is the drawing the owner approved, and it replaces the 2026-11-16 rule
 * that the first card name no store platform. The headline still names none.
 *
 * ★A LINE IS AN APPROVED CLAIM (`lib/seo/capabilities.ts`), SHORTENED AND NEVER WIDENED: drop detail, never add scope.
 * Each live or beta row names the claim ids it rests on, and auth-copy.test.ts fails if one is missing or not live enough.
 * Support is not live, so it has no claim: it says "Coming soon" and speaks in the future. The same test holds each
 * status to the homepage's, so a product cannot be live here and coming soon there. No number, and no price.
 */
export interface PanelItem {
  pillar: "commerce" | "content" | "growth" | "support" | "presence";
  status: "live" | "beta" | "soon";
  line: string;
  /** The approved claim ids (capabilities.ts) the line shortens. Empty only for a product that is coming soon. */
  claims: readonly string[];
}

export const PANEL_HEADLINE = { lead: "Five specialists.", mark: "One sign-in." } as const;

/** In the homepage's order (PILLARS). */
export const PANEL: readonly PanelItem[] = [
  {
    pillar: "commerce",
    status: "live",
    line: "Answers shoppers from your real catalogue, inside your Shopify store.",
    claims: ["commerce.ai_shopping_assistant.answers_from_catalogue"],
  },
  {
    pillar: "content",
    status: "live",
    line: "Learns how your brand writes, and posts approved content to LinkedIn, X, Facebook and Instagram.",
    claims: ["content.brand_voice.learns_your_voice", "content.social_publishing.four_networks"],
  },
  {
    pillar: "growth",
    status: "live",
    line: "Drafts a first growth strategy and a channel recommendation for you to approve.",
    claims: ["growth.campaign_planning.plan_for_approval"],
  },
  {
    pillar: "support",
    status: "soon",
    line: "Will answer shoppers on WhatsApp and hand the hard ones to your team.",
    claims: [],
  },
  {
    pillar: "presence",
    status: "beta",
    line: "Prepares changes to your Google Business Profile for an admin to approve.",
    claims: ["presence.gbp_management.prepare_and_approve"],
  },
];

/**
 * The ticks under the primary button. ★A TRIAL ONLY WHEN THE CATALOG GIVES ONE (`trialNote`, owner rule 2026-10-06):
 * no `trialDays`, no trial line, and "no credit card" travels with the trial because the signup trial collects none.
 * The second tick is about access: open signups are live the same day, a gated platform emails the link on approval.
 */
export function signupTicks(trialDays: number | null, preLaunch: boolean, mode: SignupModeInput): readonly string[] {
  const note = trialNote(trialDays, mode);
  return [...(note ? [note] : []), preLaunch ? "We’ll email your link" : "Live the same day"];
}
