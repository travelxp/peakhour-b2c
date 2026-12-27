/**
 * GM-2: a plan sent for confirmation and not yet confirmed. Kept apart from `growth-v2-setup` so the dashboard layout, which only
 * forgets it, does not pull the ad-channel registry into every page's bundle.
 */
import type { ConfirmPlanBody } from "@/lib/api/growth-v2";

// -- A plan sent, waiting for its WhatsApp confirmation ------------------------------------------------

/**
 * ★THE API DOES NOT REPORT A PENDING FIRST PLAN. `pendingChange` on the rules answer is a mandate CHANGE (it has a decision); a
 * first plan is a pending confirmation row with no decision, and no read returns it. So this browser remembers what it sent, for
 * as long as the link lives, and Growth home reads that. It is a convenience, never a claim: it is only consulted while the api
 * says there is no plan, so a confirmed plan always wins, and it expires with the link.
 */
export const PENDING_PLAN_TTL_MS = 24 * 60 * 60 * 1000;

export interface PendingPlan {
  sentAt: number;
  /** The plan as sent, so "Send the link again" needs no wizard. */
  body: ConfirmPlanBody;
}

export const pendingPlanKey = (businessId: string): string => `ph.growth.pendingPlan.${businessId}`;

export function serializePendingPlan(body: ConfirmPlanBody, now: number): string {
  return JSON.stringify({ sentAt: now, body } satisfies PendingPlan);
}

/** The remembered plan, or undefined when there is none, it is unreadable, it is from the future, or its link has run out. */
export function parsePendingPlan(raw: string | null | undefined, now: number): PendingPlan | undefined {
  if (!raw) return undefined;
  try {
    const v = JSON.parse(raw) as Partial<PendingPlan> | null;
    if (!v || typeof v.sentAt !== "number" || !v.body || typeof v.body !== "object") return undefined;
    if (v.sentAt > now || now - v.sentAt >= PENDING_PLAN_TTL_MS) return undefined;
    if (!Array.isArray(v.body.goals) || typeof v.body.monthlyCeiling !== "number" || typeof v.body.currency !== "string") return undefined;
    return { sentAt: v.sentAt, body: v.body };
  } catch {
    return undefined;
  }
}

/** Remember that a plan was sent (called by the confirm mutation itself, so it does not depend on a screen staying mounted). Never throws. */
export function rememberPendingPlan(businessId: string | undefined, body: ConfirmPlanBody): void {
  if (!businessId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(pendingPlanKey(businessId), serializePendingPlan(body, Date.now()));
  } catch {
    // Private window or blocked storage: the confirmation still works, Growth home just cannot say it is waiting.
  }
}

export function readPendingPlan(businessId: string | undefined): PendingPlan | undefined {
  if (!businessId || typeof window === "undefined") return undefined;
  try {
    return parsePendingPlan(window.localStorage.getItem(pendingPlanKey(businessId)), Date.now());
  } catch {
    return undefined;
  }
}

/** Once the api reports a plan, the remembered send is finished business. */
export function forgetPendingPlan(businessId: string | undefined): void {
  if (!businessId || typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(pendingPlanKey(businessId));
  } catch {
    // nothing to forget
  }
}
