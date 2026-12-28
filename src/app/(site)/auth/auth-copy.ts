import { trialNote, type SignupModeInput } from "@/lib/trial-copy";

/**
 * The words on /auth that are not the form: the panel beside it, and the ticks under the button.
 *
 * ★THE PANEL IS THE FIVE PRODUCTS (owner, 2026-12-28), with the homepage's names, artwork and status, so the step from the
 * website to sign-in reads as one place.
 * ★NAMES ONLY, NO SENTENCES (owner, 2026-12-28: "too much crowded. Should be more cleaner, less of text"). What each product
 * does is on the website; a person here came to sign in. So the panel makes no claim, and names no store platform.
 * A status is still said where a product is not live: auth-copy.test.ts holds each one to the homepage's, so a product
 * cannot look live here and be coming soon there.
 */
export interface PanelItem {
  pillar: "commerce" | "content" | "growth" | "support" | "presence";
  status: "live" | "beta" | "soon";
}

export const PANEL_HEADLINE = { lead: "Five specialists.", mark: "One sign-in." } as const;

/** In the homepage's order (PILLARS). */
export const PANEL: readonly PanelItem[] = [
  { pillar: "commerce", status: "live" },
  { pillar: "content", status: "live" },
  { pillar: "growth", status: "live" },
  { pillar: "support", status: "soon" },
  { pillar: "presence", status: "beta" },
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
