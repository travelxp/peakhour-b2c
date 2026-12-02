import { ApiError } from "@/lib/api";
import type { AdPlatform, GuardrailsPatch, MandatePatch, MandateView, RulesResponse } from "@/lib/api/growth-v2";
import { parseAmount } from "@/lib/growth-v2-firstrun";
import { formatDate } from "@/lib/growth-v2-figure";

/**
 * Rules (plan 1 and 2.10, row H5): turning a switch or an edit into the request the api takes, and saying what came back.
 *
 * ★PURE, SO IT CAN BE TESTED WITHOUT A BROWSER. The screen only renders; which key a switch sends is decided here.
 * ★A GUARDRAIL CHANGE IS A PATCH WITH THE ONE KEY IT CHANGES. The api keeps every rule the request does not name, so a
 * switch never sends (and never clobbers) a rule the screen did not show.
 * ★A MANDATE EDIT SENDS ONLY WHAT CHANGED, and the api writes none of it: it sends the owner a confirmation link.
 * There is no autonomy control anywhere: the level moves by the engine's own demotion or a promotion the owner approves.
 */

type Guardrails = RulesResponse["guardrails"];

/**
 * GM-6: the line under "Your plan" says who actually pressed Start plan. The Shopify store owner is named as such (a store owner is not the Peakhour account's
 * owner, and in an account an agency has claimed they are different people); a Peakhour user's start, or one the record did not name anyone for, was started in
 * Peakhour. A plan confirmed by the WhatsApp link and one-time code keeps saying so (that is how it was confirmed, and the actor is for in-app starts), and an actor
 * kind this page does not know is given no place to be wrong about. The sentence never names the person: the plan's own record keeps the name and email.
 */
export function startedLine(c: MandateView["confirmation"]): string {
  const date = formatDate(c.at);
  const renews = formatDate(c.renewsAt);
  const was =
    c.via === "signed_link_otp"
      ? `Confirmed with a one-time code on ${date}.`
      : c.actor?.kind === "shopify_store_owner"
        ? `Started in Shopify by the store owner, ${date}.`
        : c.actor === undefined || c.actor.kind === "peakhour_user"
          ? `Started in Peakhour, ${date}.`
          : `Started on ${date}.`;
  return `${was} Renews on ${renews}.`;
}

export const DEFAULT_QUIET_HOURS = { start: "22:00", end: "07:00" } as const;

export type GuardrailChange =
  | { kind: "approved_assets"; on: boolean }
  | { kind: "quiet_hours"; value: { start: string; end: string } | null }
  | { kind: "channel"; platform: AdPlatform; allowed: boolean }
  | { kind: "blocked_terms"; terms: string[] };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The request for one change, or the sentence that says why it cannot be made. */
export function guardrailPatchFor(g: Guardrails, change: GuardrailChange): { patch: GuardrailsPatch } | { error: string } {
  switch (change.kind) {
    case "approved_assets":
      return { patch: { approvedAssetsOnly: change.on } };
    case "quiet_hours": {
      if (change.value === null) return { patch: { quietHours: null } };
      if (!HHMM.test(change.value.start) || !HHMM.test(change.value.end)) return { error: "Enter the times as 24-hour HH:MM, for example 22:00." };
      if (change.value.start === change.value.end) return { error: "Quiet hours need different start and end times." };
      return { patch: { quietHours: { start: change.value.start, end: change.value.end } } };
    }
    case "blocked_terms":
      return { patch: { blockedTerms: change.terms } };
    case "channel": {
      if (g.allowedChannels !== null) {
        const next = change.allowed ? [...new Set([...g.allowedChannels, change.platform])] : g.allowedChannels.filter((p) => p !== change.platform);
        if (next.length === 0) return { error: "Keep at least one channel on. To stop all advertising, use the halt switch instead." };
        return { patch: { allowedChannels: next as AdPlatform[] } };
      }
      const denied = new Set(g.deniedChannels);
      if (change.allowed) denied.delete(change.platform);
      else denied.add(change.platform);
      return { patch: { deniedChannels: [...denied] as AdPlatform[] } };
    }
  }
}

/** Whether the engine may use a channel, by the allow list when there is one, else by the deny list. */
export function channelAllowed(g: Guardrails, platform: AdPlatform): boolean {
  return g.allowedChannels !== null ? g.allowedChannels.includes(platform) : !g.deniedChannels.includes(platform);
}

/**
 * The Guardrails page's one plan edit (PL-3): the monthly ceiling. Each goal's outcome, target and share are changed on Goals
 * (`growth-v2-goals.ts`). Undefined when the ceiling is unchanged.
 */
export function ceilingPatchFor(m: Pick<MandateView, "monthlyCeiling">, typed: string): MandatePatch | { error: string } | undefined {
  const ceiling = parseAmount(typed);
  if (ceiling === undefined) return { error: "Enter a monthly ceiling above zero." };
  return ceiling === m.monthlyCeiling ? undefined : { monthlyCeiling: ceiling };
}

/** The words for a change request that came back refused. Codes the api writes for the merchant show their sentence. */
const MERCHANT_FACING: ReadonlySet<string> = new Set(["NO_MANDATE", "NO_CHANGE", "OUTCOME_NOT_OFFERED", "TARGET_NEEDED", "NO_VERIFIED_CONTACT", "SEND_FAILED", "GOAL_NOT_FOUND", "SHARES_DONT_ADD_UP", "LINK_BUSY"]);

export function patchErrorMessage(err: unknown): string {
  if (err instanceof ApiError && MERCHANT_FACING.has(err.code ?? "")) return err.message;
  // A guardrail refusal is written in the merchant's words too (the api builds it for the card).
  if (err instanceof ApiError && err.code === "VALIDATION_ERROR" && err.message && err.message !== "Invalid body") return err.message;
  return "We could not save that. Try again in a moment.";
}

/** "Sent for confirmation" copy, shown once a mandate edit has started its WhatsApp link. */
export const SENT_FOR_CONFIRMATION = "Sent for confirmation. Open the link we sent to your WhatsApp and enter the code. Nothing changes until you do.";
