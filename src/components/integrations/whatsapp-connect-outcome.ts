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

export type TargetPhaseFromError = "not_linked" | "error";

/**
 * GET /target-business answers an unlinked store AND a store the signed-in user is not a member of with the SAME 404 (status, code and text), so a non-member cannot
 * tell a customer's shop from a non-customer's: one code, one message ("not linked, or not your account").
 */
export function targetPhaseFromError(err: { code?: string } | null | undefined): TargetPhaseFromError {
  return err?.code === "STORE_NOT_LINKED" ? "not_linked" : "error";
}

/**
 * The words of the connect choice (prototype, Content > WhatsApp, not connected): the question, the two numbers, and each state. One place, so the card and its test read the same lines.
 */
export const CONNECT_COPY = {
  question: "Which number should customers message?",
  appTitle: "The one in my WhatsApp Business app",
  appText: "Keep using the app on your phone. Peakhour works on the same number beside it. Have ready: the phone, the latest version of the app, and at least a week of use on it.",
  newTitle: "A new number just for this",
  newText: "Any number that can take an SMS or a call and is not on WhatsApp now. Meta checks it in the window that opens, and can make the WhatsApp account for you.",
  button: "Connect WhatsApp",
  free: "free",
  hint: "Opens Meta's window. Keep this page open.",
  closed: "WhatsApp was not connected. Meta's window closed before the last step. Nothing changed.",
  notLinkedTitle: "This store isn't linked to your account",
  notLinked: "Sign in with the account that owns the store, or ask its owner to add you.",
  cannotCheckTitle: "We couldn't check which store this is",
  cannotCheck: "Nothing changed. Wait a moment, then try again.",
  tryAgain: "Try again",
} as const;

/** The wrong-business card: the store is under another business than the one open, and customers would reach that business's team. */
export function wrongBusinessText(shop: string, businessName: string | null | undefined): string {
  const name = businessName?.trim() || "another business";
  return `This store belongs to another business. ${shop} is under ${name}, and you have a different one open. Customers would reach the wrong team.`;
}

export const switchToLabel = (businessName: string | null | undefined): string => `Switch to ${businessName?.trim() || "that business"}`;
