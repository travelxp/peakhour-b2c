/**
 * OA5-1/2/3: what the Pricing and Autopilot pages say about deciding on a live price, as pure functions.
 *
 * The api owns the rule (`hasInAppSpendAuthority`: an owner or admin); this only mirrors it so a button is disabled with its reason rather
 * than pressed and refused. Nothing here sets a price or decides an outcome.
 */

import { ApiError } from "@/lib/api";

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
export function approvalToast(answer: unknown): ApprovalToast {
  const offer = isObj(answer) && isObj(answer.offer) ? answer.offer : null;
  const state = offer && typeof offer.state === "string" ? offer.state : null;
  const message = offer && typeof offer.message === "string" && offer.message ? offer.message : undefined;
  if (state === null || state === "not_offer") return { tone: "info", title: "Approval saved" };
  if (state === "created" || state === "exists") return { tone: "success", title: "Promotion approved and set up" };
  if (state === "not_supported") return { tone: "info", title: "Saved. Nothing was changed on your store.", description: message };
  return { tone: "info", title: "Approval saved, but not set up", description: message ?? "Nothing was changed on your store." };
}

/** The api refusals whose sentence is written for the merchant. Anything else (a network error, a 500) says nothing of its own. */
const KNOWN_REFUSALS = new Set(["OFFER_NOT_READY"]);

/** The api's two "already decided" 409 shapes: `Action is <status>, can't be approved` and `Recommendation is already <status>`. */
const DECIDED_409 = /^(Action is \w+|Recommendation is already \w+)/;

/**
 * A refused approve, in one sentence.
 * - OFFER_NOT_READY and any other refusal the api words for the merchant: the api's own sentence (any 4xx but a parse error).
 * - NOT_AUTHORISED: the role sentence.
 * - 404 NOT_FOUND, and the two decided 409 shapes: nothing a retry can fix, so a plain sentence and no "try again".
 * - "Recommendation is no longer pending" may be an expiry or a decision, so it is worded neutrally.
 * - Any other 409 (for example "approved but could not be set up", which a retry fixes): the api's sentence, then a retry line.
 * - A network error, a 5xx or a parse error: "Please try again."
 */
export function approvalFailure(error: unknown): string {
  const RETRY = "Please try again.";
  if (!(error instanceof ApiError)) return RETRY;
  if (error.code === "NOT_AUTHORISED") return DECIDER_REASON;
  if (KNOWN_REFUSALS.has(error.code) && error.message) return error.message;
  if (error.status === 404 && error.code === "NOT_FOUND") return "This no longer exists. The list will refresh.";
  if (error.status === 409) {
    if (/no longer pending/i.test(error.message)) return "This is no longer waiting for approval. The list will refresh.";
    if (DECIDED_409.test(error.message)) return "This was already decided, so it can't be approved again. The list will refresh.";
    return error.message ? `${error.message} ${RETRY}` : RETRY;
  }
  if (error.status >= 400 && error.status < 500 && error.code !== "PARSE_ERROR" && error.message) return error.message;
  return RETRY;
}

/** The reason box: trimmed, and absent when empty, so the api records no reason rather than a blank one. */
export function rejectReason(text: string): string | undefined {
  const t = text.trim().slice(0, 200);
  return t === "" ? undefined : t;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object";
}
