import type { StatusTone } from "@/components/console/status-pill";

/**
 * One Instagram and Facebook ad's state in the merchant's words (G1b, the campaign page's Ads tab). Meta's `effective_status` says what the ad is really doing
 * (in review, not approved, running, paused by its campaign); `status` is only what somebody last set. Both are read; the review state wins when there is one.
 * ★An unknown word is shown as it came, never as "Running": the pill must not say an ad is fine when Meta said something we have no word for.
 */
export interface ReviewState {
  label: string;
  tone: StatusTone;
  /** A sentence for what the person can do, when there is one. */
  help?: string;
  /** True only while the ad can serve: the Pause button's cue. */
  running: boolean;
}

export function reviewOf(ad: { status: string; effectiveStatus?: string }): ReviewState {
  const eff = (ad.effectiveStatus ?? "").toUpperCase();
  switch (eff) {
    case "PENDING_REVIEW":
    case "IN_PROCESS":
      return { label: "In review", tone: "info", help: "Meta is checking it. This usually takes under a day.", running: false };
    case "DISAPPROVED":
      return { label: "Not approved", tone: "crit", help: "Meta did not approve this ad. Edit it in Ad creatives and add it again, or ask Meta to review it again.", running: false };
    case "WITH_ISSUES":
      return { label: "Has issues", tone: "high", help: "Meta found a problem that may stop it showing.", running: true };
    case "PREAPPROVED":
      return { label: "Approved, waiting to start", tone: "ok", running: false };
    case "ACTIVE":
      return { label: "Running", tone: "ok", running: true };
    case "PAUSED":
      return { label: "Paused", tone: "med", running: false };
    case "CAMPAIGN_PAUSED":
    case "ADSET_PAUSED":
      return { label: "Paused above it", tone: "med", help: "The campaign or its ad set is paused, so this ad is not showing.", running: false };
    case "ARCHIVED":
    case "DELETED":
      return { label: "Removed", tone: "lock", running: false };
    case "":
      break;
    default:
      return { label: eff.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), tone: "med", running: false };
  }
  const s = ad.status.toLowerCase();
  if (s === "active" || s === "enabled") return { label: "Running", tone: "ok", running: true };
  if (s === "paused") return { label: "Paused", tone: "med", running: false };
  return { label: ad.status, tone: "med", running: false };
}
