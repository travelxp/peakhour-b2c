/**
 * DC-2: when does a campaign create have to ask for the advertising declaration FIRST.
 *
 * ★THE VERDICT IS THE API'S (`declarationStatus`, DC-1). This file never compares notice versions: a copy of that rule here is
 * a second opinion that drifts, and the merchant would be stopped by one and let through the other. An ABSENT field (an api
 * without DC-1, or a settings read that failed) is `unknown` and gates nothing: the api refusal remains the safety net.
 */

export type DeclarationStatusState = "ok" | "missing" | "superseded" | "incomplete";

export interface DeclarationStatusField {
  state: DeclarationStatusState;
  reason?: string;
}

export type DeclarationGateState = DeclarationStatusState | "unknown";

/** The state the gate acts on. Anything the api did not say, or said in a shape this app does not know, is `unknown`. */
export function declarationGateState(field: DeclarationStatusField | undefined | null): DeclarationGateState {
  const s = field?.state;
  return s === "ok" || s === "missing" || s === "superseded" || s === "incomplete" ? s : "unknown";
}

/** True only when the api said a create would be refused. `unknown` is not a reason to stop anybody. */
export function declarationNeedsConfirming(state: DeclarationGateState): boolean {
  return state === "missing" || state === "superseded" || state === "incomplete";
}

/** The one line under "Confirm your advertising declaration": why, in the merchant's words. */
export function declarationWhyLine(state: DeclarationGateState): string {
  switch (state) {
    case "superseded":
      return "The wording changed, so your earlier answer can't be used.";
    case "incomplete":
      return "One question is still unanswered, so new ads can't run yet.";
    case "missing":
      return "You haven't declared yet, and new ads can't run until you do.";
    default:
      return "";
  }
}

/** The errors a create can still return when the gate was bypassed or the status was stale. */
const DECLARATION_REFUSALS: ReadonlySet<string> = new Set([
  "DECLARATION_MISSING",
  "DECLARATION_SUPERSEDED",
  "DECLARATION_COUNTRY_MISSING",
  "DECLARATION_REQUIRED",
]);

export function isDeclarationRefusal(code: string | undefined | null): boolean {
  return !!code && DECLARATION_REFUSALS.has(code);
}

/** Only an owner or an admin can declare for the business (same rule as the other business-level settings). Unknown role: show the form, the api decides. */
export function canDeclareForBusiness(role: string | null | undefined): boolean {
  return role == null || role === "owner" || role === "admin";
}
