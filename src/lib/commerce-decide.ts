/**
 * OA5-1/2/3: what the Pricing and Autopilot pages say about deciding on a live price, as pure functions.
 *
 * The api owns the rule (`hasInAppSpendAuthority`: an owner or admin); this only mirrors it so a button is disabled with its reason rather
 * than pressed and refused. Nothing here sets a price or decides an outcome.
 */

const LEVEL: Record<string, number> = { viewer: 10, editor: 20, admin: 30, owner: 40 };

/** May this role approve, reject, ship or undo a change to live prices? Unknown or missing is no. */
export function canDecidePrices(role: string | undefined | null): boolean {
  return (LEVEL[role ?? ""] ?? 0) >= LEVEL.admin!;
}

export const DECIDER_REASON = "Only an owner or admin can change live prices.";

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
  if (state === null || state === "not_offer") return { tone: "info", title: "Approval saved", description: "Nothing was changed on your store." };
  if (state === "created" || state === "exists") return { tone: "success", title: "Promotion approved and set up" };
  if (state === "not_supported") return { tone: "info", title: "Saved. Nothing was changed on your store.", description: message };
  return { tone: "info", title: "Approval saved, but not set up", description: message ?? "Nothing was changed on your store." };
}

/** A refused approve (422 OFFER_NOT_READY and the like): the api's own sentence, else a plain one. */
export function approvalFailure(error: unknown): string {
  const m = isObj(error) && typeof error.message === "string" ? error.message : "";
  return m || "Please try again.";
}

/** The reason box: trimmed, and absent when empty, so the api records no reason rather than a blank one. */
export function rejectReason(text: string): string | undefined {
  const t = text.trim().slice(0, 500);
  return t === "" ? undefined : t;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object";
}
