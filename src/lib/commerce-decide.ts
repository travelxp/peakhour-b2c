/**
 * OA5-1/2/3: what the Pricing and Autopilot pages say about deciding on a live price, as pure functions.
 *
 * The api owns the rule (`hasInAppSpendAuthority`: an owner or admin); this only mirrors it so a button is disabled with its reason rather
 * than pressed and refused. Nothing here sets a price or decides an outcome.
 */

import { ApiError } from "@/lib/api";
import { fmtNum } from "@/lib/number-format";

const LEVEL: Record<string, number> = { viewer: 10, editor: 20, admin: 30, owner: 40 };

/** May this role approve, reject, ship or undo a change to live prices? Unknown or missing is no. */
export function canDecidePrices(role: string | undefined | null): boolean {
  return (LEVEL[role ?? ""] ?? 0) >= LEVEL.admin!;
}

/** May this role take the safety actions (undo, dismiss a suggestion)? An editor or above. */
export function canActOnPrices(role: string | undefined | null): boolean {
  return (LEVEL[role ?? ""] ?? 0) >= LEVEL.editor!;
}

export const SAFETY_REASON = "Only an editor, admin or owner can do this.";

export const DECIDER_REASON = "Only an owner or admin can change live prices.";

/** The one line under a locked row: what is held back and what the viewer may still do. */
export const ROLE_NOTICE = "Only an owner or admin can approve or start this. An editor can dismiss or undo.";

export type ApprovalTone = "success" | "info";
export interface ApprovalToast {
  tone: ApprovalTone;
  title: string;
  description?: string;
}

/**
 * What an approve answer really did. The api answers `{ approvalStatus, offer?: { state, message? } }`; a promotion that is only recorded
 * (not an offer, or an offer its store type cannot create) changed nothing on the store, and the toast says so. ★A state this does not know
 * is read as "saved, not confirmed set up", never as a success.
 */
/**
 * ★The dashboard approve may settle an unpaid composer offer and say so: `charged: true` (with `peaks` when it knows). Said only when the api says it; absent, nothing is said about Peaks.
 * ★A charge is the exact figure the ledger took (up to 2 decimals, trailing zeros dropped, no currency), like the Shopify app; the nearest-5 rule is for quotes only.
 */
export function chargedLine(answerOrDetails: unknown): string | undefined {
  if (!isObj(answerOrDetails) || answerOrDetails.charged !== true) return undefined;
  const peaks = answerOrDetails.peaks;
  return typeof peaks === "number" && peaks > 0 ? `${fmtNum(peaks, { maximumFractionDigits: 2 })} ${peaks === 1 ? "Peak" : "Peaks"} charged.` : "Peaks were charged.";
}

export function approvalToast(answer: unknown): ApprovalToast {
  const t = approvalToastBase(answer);
  const c = chargedLine(answer);
  return c ? { ...t, description: [t.description, c].filter(Boolean).join(" ") } : t;
}

function approvalToastBase(answer: unknown): ApprovalToast {
  const offer = isObj(answer) && isObj(answer.offer) ? answer.offer : null;
  const state = offer && typeof offer.state === "string" ? offer.state : null;
  const message = offer && typeof offer.message === "string" && offer.message ? offer.message : undefined;
  if (state === null || state === "not_offer") return { tone: "info", title: "Approval saved" };
  if (state === "created" || state === "exists") return { tone: "success", title: "Promotion approved and set up" };
  if (state === "not_supported") return { tone: "info", title: "Saved. Nothing was changed on your store.", description: message };
  return { tone: "info", title: "Approval saved, but not set up", description: message ?? "Nothing was changed on your store." };
}

/** The api's two "already decided" 409 shapes: `Action is <status>, can't be approved` and `Recommendation is already <status>`. */
const DECIDED_409 = /^(Action is \w+|Recommendation is already \w+)/;

/** Every refusal code the approve routes send (commerce/index.ts, store-pick.ts, the auth middleware), each in one plain sentence with no "try again". */
const REFUSAL_SENTENCE: Record<string, string> = {
  NOT_AUTHORISED: DECIDER_REASON,
  NOT_FOUND: "This no longer exists. The list will refresh.",
  // FORBIDDEN is also what a viewer is answered (viewerReadOnly, requireRole), so the sentence fits both.
  FORBIDDEN: "Your role can't approve this.",
  NO_ORG: "Choose a business first.",
  NO_BUSINESS: "Choose a business first.",
  CSRF_MISSING: "Reload the page and try again.",
  CSRF_INVALID: "Reload the page and try again.",
  UNAUTHORIZED: "You have been signed out. Sign in again to approve this.",
  BAD_REQUEST: "No business is selected. Pick one, then approve this again.",
  BAD_STORE_ID: "That store could not be found. Pick a store from the list.",
  NO_SUCH_STORE: "That store is not connected to this business.",
  NO_STORE_CONNECTED: "Connect a store to this business first.",
};
/** The one sentence for a refusal this does not know: nothing was changed, and a retry is not the fix. */
const UNKNOWN_REFUSAL = "This could not be approved, and nothing was changed.";

/**
 * A refused approve, in one sentence, chosen by the api's refusal code.
 * - OFFER_NOT_READY: the api's own sentence (written for the merchant).
 * - NOT_AUTHORISED, NOT_FOUND, FORBIDDEN, BAD_REQUEST and the store codes: one plain sentence each (REFUSAL_SENTENCE).
 * - CONFLICT: "no longer pending" and the two decided shapes say so (the list refreshes); "approved but could not be set up" is the only
 *   refusal a retry fixes (the approve finishes the set-up), so only it says "Please try again."; any other CONFLICT is the unknown sentence.
 * - 429: wait, then try again.
 * - Any other 4xx, and any code this does not know: UNKNOWN_REFUSAL (no retry wording).
 * - A network error, a 5xx or a parse error: "Please try again."
 */
export function approvalFailure(error: unknown): string {
  const RETRY = "Please try again.";
  if (!(error instanceof ApiError)) return RETRY;
  // ★a refusal may also say the dashboard settled the composer's charge first
  const charged = chargedLine(error.details);
  const said = failureSentence(error, RETRY);
  return charged ? `${said} ${charged}` : said;
}

function failureSentence(error: ApiError, RETRY: string): string {
  // the offer or its charge could not be read: nothing was approved, and trying again is the fix
  if (error.status === 503 && error.code === "TRY_AGAIN") return "We couldn't read this offer just now. Nothing was approved. Try again in a moment.";
  // a composer press is still starting this offer
  if (error.code === "APPROVAL_IN_PROGRESS") return "This offer is still being started from another press. Wait a moment, then check Offers › Running.";
  if (error.status >= 500 || error.code === "PARSE_ERROR" || error.status === 0) return RETRY;
  if (error.status === 429) return "Too many requests. Wait a minute, then try again.";
  if (error.code === "OFFER_NOT_READY" && error.message) return error.message;
  if (error.code === "CONFLICT" || error.status === 409) {
    if (/no longer pending/i.test(error.message)) return "This is no longer waiting for approval. The list will refresh.";
    if (DECIDED_409.test(error.message)) return "This was already decided, so it can't be approved again. The list will refresh.";
    if (/could not be set up/i.test(error.message)) return `${error.message} ${RETRY}`;
    return UNKNOWN_REFUSAL;
  }
  return Object.hasOwn(REFUSAL_SENTENCE, error.code) ? REFUSAL_SENTENCE[error.code]! : UNKNOWN_REFUSAL;
}

/** The reason box: trimmed, and absent when empty, so the api records no reason rather than a blank one. */
export function rejectReason(text: string): string | undefined {
  const t = text.trim().slice(0, 200);
  return t === "" ? undefined : t;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object";
}
