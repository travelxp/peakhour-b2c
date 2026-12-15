import { ApiError } from "@/lib/api";
import type { AdsReviewResult } from "@/lib/api/growth";
import { NO_PLAN_COPY, PLAN_INACTIVE_CODE } from "@/lib/no-plan";

/**
 * What "Review LinkedIn ads now" says back, in plain words, from what the api answered.
 * Every line says whether the merchant was charged, and every claim is the api's: a review is gated before its model call, and the
 * three "nothing to do" answers (`already_ran`, `optimizer_disabled`, `no_data`) are returned before the gate is asked.
 */

export type ReviewTone = "ok" | "info";
export interface ReviewLine {
  tone: ReviewTone;
  text: string;
}

export function reviewResultLine(r: AdsReviewResult): ReviewLine {
  if (r.created) {
    if (r.proposalCount === 0) return { tone: "ok", text: "Reviewed your LinkedIn ads. Nothing needs to change this week." };
    const n = r.proposalCount;
    return { tone: "ok", text: `Reviewed your LinkedIn ads. ${n} new ${n === 1 ? "decision is" : "decisions are"} waiting on you.` };
  }
  switch (r.reason) {
    case "already_ran":
      return { tone: "info", text: "Your LinkedIn ads were already reviewed this week. Nothing was charged." };
    case "already_running":
      return { tone: "info", text: "A review of your LinkedIn ads is already running. Wait for it to finish. You are charged once." };
    case "optimizer_disabled":
      return { tone: "info", text: "Growth is not set up for your business yet, so there is nothing to review. Nothing was charged." };
    case "no_data":
      return { tone: "info", text: "There are no LinkedIn posts from the last 7 days and no campaigns to review. Nothing was charged." };
  }
}

/** What a refused or failed review asks the person to do next. */
export type ReviewFailure = {
  text: string;
  /** Peaks are short: the way forward is Add Peaks, not a retry. */
  addPeaks: boolean;
  /** The business has no active plan: the way forward is a subscription. */
  plan: boolean;
  /** Pressing the button again can work. */
  retry: boolean;
  /** The Growth settings are what stops it. */
  settings: boolean;
};

const NOT_CHARGED = "Nothing was charged.";

export function reviewFailure(err: unknown): ReviewFailure {
  const base = { addPeaks: false, plan: false, retry: false, settings: false };
  const code = err instanceof ApiError ? err.code : undefined;
  switch (code) {
    case "CREDITS_EXHAUSTED":
      return { ...base, addPeaks: true, text: `Peakhour paused this because your Peaks are low. Add Peaks and it picks up again. ${NOT_CHARGED}` };
    case PLAN_INACTIVE_CODE:
      return { ...base, plan: true, text: NO_PLAN_COPY };
    case "CHANNEL_DENIED":
      return { ...base, settings: true, text: "Your Growth settings don't let Peakhour use this channel for your business, so it will not review it. Change that there to continue." };
    case "ENGINE_OFF":
      return { ...base, settings: true, text: `Reviews are switched off for your business, so Peakhour did not run one. ${NOT_CHARGED}` };
    case "PRICE_UNAVAILABLE":
      return { ...base, retry: true, text: `This review has no price set just now, so Peakhour did not run it. ${NOT_CHARGED}` };
    case "PEAKS_READ_FAILED":
      return { ...base, retry: true, text: `Peakhour could not check your Peaks just now, so it did not run the review. ${NOT_CHARGED}` };
    case "FORBIDDEN":
      return { ...base, text: REVIEW_EDITOR_ONLY };
    default:
      return { ...base, retry: true, text: "Couldn't run the review. Try again in a moment. If you were charged, it shows on your Peaks page." };
  }
}

/** Why the button is off for a viewer. Reviews use Peaks, so they take an editor, the same line Ask Peakhour Summit gives. */
export const REVIEW_EDITOR_ONLY = "Reviewing your ads uses Peaks, so it takes an editor role. Ask an owner or admin to change your role.";
