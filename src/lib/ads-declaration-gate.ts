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

export type DeclarationChannel = "meta" | "google" | "linkedin";

/**
 * ★CHANNEL-AWARE: a create is stopped up front only where THAT channel's create refuses on the declaration.
 *   - meta: `resolveSpecialAdCategories` refuses missing, superseded and incomplete, so any not-ok state gates.
 *   - google: the api accepts the per-campaign "not political" tick, and refuses (DECLARATION_REQUIRED) only with no current
 *     declaration AND no tick, so the form is never blocked; the refusal carries a button instead.
 *   - linkedin: the boost dialog carries its own answer, so it is never blocked either; a refusal toast carries the button.
 */
export function declarationGateFor(channel: DeclarationChannel, state: DeclarationGateState): boolean {
  return channel === "meta" && declarationNeedsConfirming(state);
}

/**
 * What the dashboard banner blocks, or null when it should not show. "meta": Meta creates are refused. "all": autonomous creates
 * on any connected channel go NOT_DECLARED (missing/superseded). Only for a business that has such a channel connected.
 */
export function declarationBannerScope(
  state: DeclarationGateState,
  connected: { meta: boolean; any: boolean },
): "meta" | "all" | null {
  if ((state === "missing" || state === "superseded") && connected.any) return "all";
  if (declarationGateFor("meta", state) && connected.meta) return "meta";
  return null;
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

/**
 * DC-2/DC-1: why saving the declaration "for future campaigns" failed. The api refuses a CHANGE from a non-owner/admin with a 403
 * FORBIDDEN, and that is not DECLARATION_INCOMPLETE: it gets the api's own sentence rather than the incomplete copy.
 */
export function futureDeclarationFailure(err: unknown): { forbidden: boolean; message?: string } {
  const e = err as { status?: number; code?: string; message?: string } | null | undefined;
  if (e && (e.status === 403 || e.code === "FORBIDDEN")) return { forbidden: true, message: e.message };
  return { forbidden: false };
}

export const FUTURE_DECLARATION_OWNER_ONLY =
  "Only an owner or admin can set the declaration for future campaigns. This campaign carries your answer either way.";

/** Only an owner or an admin can declare for the business (same rule as the other business-level settings). Unknown role: show the form, the api decides. */
export function canDeclareForBusiness(role: string | null | undefined): boolean {
  return role == null || role === "owner" || role === "admin";
}
