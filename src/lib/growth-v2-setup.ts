/**
 * GM-2: what Growth home says before there is a plan.
 *
 * Two pure pieces, so neither needs a screen to be tested: which ad channels a merchant can start a campaign on by hand (and
 * where), and whether a plan they sent is still waiting for its WhatsApp confirmation.
 */
import type { ConfirmPlanBody } from "@/lib/api/growth-v2";
import { ADS_ROUTE } from "@/lib/growth-v2-nav";
import { adsChannelConnectionState, ADS_CHANNELS, type AdsChannelKey, type AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";

export const CONNECT_AD_ACCOUNT_HREF = "/dashboard/integrations";

export interface ManualCampaignLink {
  key: AdsChannelKey;
  label: string;
  href: string;
}

/**
 * Where each channel's New campaign opens. Meta and X open their dialog (`?new=1`); Google's New campaign button is on its panel;
 * LinkedIn has no New campaign (a campaign there is a boosted post, made from Content), so it is not offered here.
 */
const ENTRY: Partial<Record<AdsChannelKey, { label: string; query: string }>> = {
  meta: { label: "Create a Meta campaign", query: "channel=meta&new=1" },
  google: { label: "Create a Google campaign", query: "channel=google" },
  x: { label: "Create an X campaign", query: "channel=x&new=1" },
};

/** True when ANY ad channel has a connection, even a stale one or one with no manual entry (LinkedIn): "Connect an ad account" would be wrong. */
export function hasAdConnection(integrations: readonly AdsIntegrationRow[]): boolean {
  return ADS_CHANNELS.some((c) => adsChannelConnectionState(integrations, c) !== "absent");
}

/** One link per CONNECTED channel that has a way in, in the hub's selector order. A stale connection cannot create, so it is not offered. */
export function manualCampaignLinks(integrations: readonly AdsIntegrationRow[]): ManualCampaignLink[] {
  const links: ManualCampaignLink[] = [];
  for (const channel of ADS_CHANNELS) {
    const entry = ENTRY[channel.key];
    if (!entry) continue;
    if (adsChannelConnectionState(integrations, channel) !== "connected") continue;
    links.push({ key: channel.key, label: entry.label, href: `${ADS_ROUTE}?${entry.query}` });
  }
  return links;
}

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
