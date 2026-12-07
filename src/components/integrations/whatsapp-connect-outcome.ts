/**
 * Pure readers of what the WhatsApp connect endpoints answer (FX-S1B round 3), kept out of the card so they can be tested without rendering it.
 */

/** The relevant part of POST /v1/meta/whatsapp/embedded-signup. */
export interface MovedFields {
  /** How many rows of the SAME organisation's other businesses held this number and were retired by this connect. */
  movedFromOtherBusiness?: number;
  movedFromBusinesses?: Array<{ businessId: string; name: string | null }>;
}

/**
 * The line the connect page shows when the number was taken from another business of the organisation: that business no longer gets WhatsApp.
 * Null when nothing moved. The names come from the api (same organisation only); a business with no name reads as "another business".
 */
export function movedFromNotice(res: MovedFields): string | null {
  if (!res.movedFromOtherBusiness || res.movedFromOtherBusiness < 1) return null;
  const names = [...new Set((res.movedFromBusinesses ?? []).map((b) => b.name?.trim()).filter((n): n is string => Boolean(n)))];
  const from = names.length > 0 ? names.join(", ") : "another business";
  return `This number was moved from ${from}; it no longer gets WhatsApp there.`;
}

export type TargetPhaseFromError = "not_linked" | "not_member" | "error";

/**
 * GET /target-business answers an unlinked store AND a store the signed-in user is not a member of with the same 404 status (so a non-member cannot tell a customer's
 * shop from a non-customer's); the code tells the page which line to show.
 */
export function targetPhaseFromError(err: { code?: string } | null | undefined): TargetPhaseFromError {
  if (err?.code === "NOT_MEMBER") return "not_member";
  if (err?.code === "STORE_NOT_LINKED") return "not_linked";
  return "error";
}
