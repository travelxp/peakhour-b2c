import { ApiError } from "@/lib/api";
import type { DecisionAction, DecisionKind, DecisionQueue, DecisionStatus, DecisionView, EngineOpView } from "@/lib/api/growth-v2";
import { PLATFORM_LABEL, formatCount, formatMoney } from "@/lib/growth-v2-figure";

/**
 * Presentation rules for the Decisions screen: which tab a decision sits in,
 * what its operations say, what it impacts, how an answer the api refused reads
 * as something the merchant can act on, and how its WhatsApp message reads.
 */

// -- Queue tabs ------------------------------------------------------------------

export type QueueTab = "needs_you" | "done" | "blocked";

/** The api's queue behind each tab. */
export const TAB_QUEUE: Record<QueueTab, DecisionQueue> = { needs_you: "open", done: "done", blocked: "blocked" };

/**
 * The server's split (plan 2.10), which the preview sample follows:
 * - Needs you: proposed, or held (parked, or sent back by a refusal the person can clear), or approved (claimed and not yet
 *   settled, so it is somewhere a person can see it).
 * - Done: everything with an end state, including what failed, what you rejected and what ran out.
 * - Blocked: not a status at all. It is the guardrail blocks, read from their own collection.
 */
export function queueTab(status: DecisionStatus): QueueTab {
  return status === "proposed" || status === "held" || status === "approved" ? "needs_you" : "done";
}

export const QUEUE_TABS: Array<{ id: QueueTab; label: string }> = [
  { id: "needs_you", label: "Needs you" },
  { id: "done", label: "Done" },
  { id: "blocked", label: "Blocked" },
];

/** The decisions in each tab. `blocked` counts no decision: the api counts its blocks. */
export function tabCounts(decisions: DecisionView[]): Record<QueueTab, number> {
  const counts: Record<QueueTab, number> = { needs_you: 0, done: 0, blocked: 0 };
  for (const d of decisions) counts[queueTab(d.status)] += 1;
  return counts;
}

// -- The four tabs (GROWTHW) ---------------------------------------------------------

/** The Decisions screen's tabs as drawn: Waiting on you, Approved, Not now, Done by Peakhour; Blocked (the guardrail stops) stays beside them. */
export type DecisionsTab = "waiting" | "approved" | "not_now" | "by_peakhour" | "blocked";

export const DECISIONS_TABS: Array<{ id: DecisionsTab; label: string }> = [
  { id: "waiting", label: "Waiting on you" },
  { id: "approved", label: "Approved" },
  { id: "not_now", label: "Not now" },
  { id: "by_peakhour", label: "Done by Peakhour" },
  { id: "blocked", label: "Blocked" },
];

/** The api queue behind each tab (the same names). */
export const DECISIONS_TAB_QUEUE: Record<DecisionsTab, DecisionQueue> = { waiting: "waiting", approved: "approved", not_now: "not_now", by_peakhour: "by_peakhour", blocked: "blocked" };

/**
 * The tab a decision sits in, the api's split (`tabFilter`): proposed is Waiting on you; approved, applied, failed or reverted after a person answered (`decidedBy`) is
 * Approved; held and rejected is Not now; what Peakhour did or closed alone (anything with nobody's answer, expired, superseded) is Done by Peakhour.
 * Every decision is in exactly one tab.
 */
export function decisionTab(d: Pick<DecisionView, "status" | "decidedBy">): Exclude<DecisionsTab, "blocked"> {
  switch (d.status) {
    case "proposed":
      return "waiting";
    case "approved":
    case "applied":
    case "failed":
    case "reverted":
      // approved with no person's answer on it (claimed by the engine, a tripwire reversal) is Peakhour's own
      return d.decidedBy ? "approved" : "by_peakhour";
    case "held":
    case "rejected":
      return "not_now";
    case "expired":
    case "superseded":
      return "by_peakhour";
    default:
      // A status the api adds later is nobody's to answer here: it sits with what Peakhour handled, never offered as something waiting on the person.
      return "by_peakhour";
  }
}

/**
 * The second line of a row for the tab it is in, as the design says it: "Approved by Tara", "Not now", "Done by Peakhour". Waiting rows say nothing extra.
 * The person's name comes from the api; with none on record it is plain "Approved" (never a made-up name).
 */
export function decisionStatusLine(d: Pick<DecisionView, "status" | "decidedBy" | "sentBack">): string | undefined {
  const tab = decisionTab(d);
  if (tab === "waiting") return undefined;
  if (tab === "approved") {
    const by = d.decidedBy?.name ? ` by ${d.decidedBy.name}` : "";
    return d.status === "failed" ? `Approved${by}, but it did not go through` : d.status === "reverted" ? `Approved${by}, then undone` : `Approved${by}`;
  }
  // A held decision is "Not now" only when a person parked it; one the engine sent back (it could not be applied) says so.
  if (tab === "not_now") return d.status === "rejected" ? "Not now, rejected" : d.sentBack === true ? "Sent back: it did not go through" : "Not now";
  switch (d.status) {
    case "applied":
      return "Done by Peakhour";
    case "failed":
      return "Peakhour could not do it";
    case "reverted":
      return "Peakhour undid it";
    case "superseded":
      return "Replaced by a newer one";
    case "expired":
      return "Ran out of time";
    case "approved":
      // claimed by the engine itself and not settled yet: it is under way, not "out of time"
      return "Peakhour is doing it";
    default:
      return "Handled by Peakhour";
  }
}

/**
 * The decisions that pass the "More filters" choices: the channel its operations touch, and the kind of change by the word the person sees
 * (several kinds share "Budget"). `null` means any.
 */
export function moreFiltered<T extends Pick<DecisionView, "ops" | "kind">>(items: T[], f: { platform: string | null; kind: string | null }): T[] {
  return items.filter((d) => (f.platform === null || d.ops.some((o) => o.platform === f.platform)) && (f.kind === null || KIND_LABEL[d.kind] === f.kind));
}

// -- Labels ------------------------------------------------------------------------

export const KIND_LABEL: Record<DecisionKind, string> = {
  budget_move: "Budget",
  budget_raise: "Budget",
  bid_strategy: "Bidding",
  creative_approval: "Creative",
  campaign_launch: "Launch",
  campaign_pause: "Pause",
  playbook_upgrade: "Playbook",
  autonomy_change: "Autonomy",
  mandate_change: "Plan change",
  channel_add: "New channel",
  content_adjustment: "Content",
  experiment_winner: "Test result",
};

export const STATUS_LABEL: Record<DecisionStatus, string> = {
  proposed: "Waiting for you",
  approved: "Approved",
  applied: "Done",
  held: "On hold",
  rejected: "Rejected",
  expired: "Expired",
  superseded: "Replaced",
  reverted: "Undone",
  failed: "Blocked",
};

/** Kinds whose approval spends or changes spend, so a WhatsApp approval needs CONFIRM, and so does the in-app one. */
const SPEND_KINDS = new Set<DecisionKind>(["budget_move", "budget_raise", "bid_strategy", "campaign_launch", "channel_add"]);
export const isSpendDecision = (kind: DecisionKind) => SPEND_KINDS.has(kind);

// -- What a person may do ---------------------------------------------------------------

/** Whether the decision's expiry has passed on this clock. A decision with no expiry never has. */
export function isExpired(d: Pick<DecisionView, "expiresAt">, now: number): boolean {
  return d.expiresAt !== undefined && new Date(d.expiresAt).getTime() <= now;
}

/** Waiting on an answer: proposed, or held (sent back to waiting, so it can be answered again). */
export const isAnswerable = (d: Pick<DecisionView, "status" | "needsPerson">) => (d.status === "proposed" || d.status === "held") && d.needsPerson;

/** Approve is on only while the decision is answerable and has not expired. */
export const canApprove = (d: DecisionView, now: number) => isAnswerable(d) && !isExpired(d, now);

/** Hold parks a proposal; a held one is already parked. */
export const canHold = (d: DecisionView, now: number) => canApprove(d, now) && d.status === "proposed";

/**
 * Undo is offered until the api's window ends. The window is the decision's live actions' own (`undoUntil`); a decision
 * without one has nothing left to undo (a protective act, already undone, or the window closed and the api dropped it).
 */
export function undoOpenUntil(d: DecisionView, now: number): number | undefined {
  if (d.status !== "applied" || d.undoUntil === undefined) return undefined;
  const t = new Date(d.undoUntil).getTime();
  return Number.isNaN(t) || t <= now ? undefined : t;
}

// -- Operations -----------------------------------------------------------------------

const OP_VERB: Record<EngineOpView["op"], string> = {
  set_daily_budget: "daily budget",
  set_status: "status",
  set_bid_strategy: "bid strategy",
  set_target: "target",
  attach_creative: "attach creative",
  detach_creative: "detach creative",
  set_geo_exclusions: "excluded areas",
  set_geo_inclusions: "targeted areas",
  create_campaign: "new campaign",
};

const showMoney = (n: number, currency: string) => (currency ? formatMoney(n, currency) : formatCount(n));

const show = (v: unknown, currency: string, isMoney: boolean): string => {
  if (typeof v === "number") return isMoney ? showMoney(v, currency) : formatCount(v);
  if (typeof v === "string") return v.replace(/_/g, " ");
  if (v === undefined || v === null) return "";
  return JSON.stringify(v);
};

/**
 * One line per operation: "Meta Ads, trip videos: daily budget 590 to 653". The api writes its own sentence for a live
 * decision (`description`, with the campaign by name); this is the fallback for an op that has none.
 */
export function describeOp(op: EngineOpView, currency: string): string {
  // GG-1c: a new campaign has no platform id yet (its ref is Peakhour's own), so it is named, with the budget it starts with, not by the ref.
  if (op.op === "create_campaign") {
    const spec = (op.to ?? {}) as { name?: unknown; dailyBudget?: unknown; currency?: unknown };
    const name = typeof spec.name === "string" && spec.name !== "" ? spec.name : "a new campaign";
    const cur = typeof spec.currency === "string" ? spec.currency : currency;
    return `${PLATFORM_LABEL[op.platform]}: start ${name}${typeof spec.dailyBudget === "number" ? ` at ${showMoney(spec.dailyBudget, cur)} a day` : ""}`;
  }
  const where = `${PLATFORM_LABEL[op.platform]}, ${op.campaignRef}`;
  // Only a budget is an amount of money. A target may be a cost or a multiplier and its unit is not in the op.
  const money = op.op === "set_daily_budget";
  const to = show(op.to, currency, money);
  if (op.op === "attach_creative" || op.op === "detach_creative") return `${where}: ${OP_VERB[op.op]} ${to}`;
  const from = op.from === undefined ? "" : `${show(op.from, currency, money)} to `;
  return `${where}: ${OP_VERB[op.op]} ${from}${to}`;
}

// -- Impact ------------------------------------------------------------------------------

/**
 * The impact range in words. `outcomes` is a count of outcomes over the horizon;
 * `cost_per_outcome` is the change in what one outcome costs, in the mandate's
 * currency, so a negative range is an improvement. `value` is a change in money,
 * `roas` a change in a multiplier.
 */
export function describeImpact(
  impact: NonNullable<DecisionView["impact"]>,
  currency: string,
  unit: { one: string; many: string },
): { range: string; caption: string } {
  const sign = (n: number) => (n > 0 ? `+${formatCount(n)}` : n < 0 ? `−${formatCount(Math.abs(n))}` : "0");
  const confidence = `${Math.round(impact.confidence * 100)}% range`;
  if (impact.metric === "outcomes") {
    return { range: `${sign(impact.low)} to ${sign(impact.high)}`, caption: `extra ${unit.many} over ${impact.horizonDays} days (${confidence})` };
  }
  if (impact.metric === "roas") {
    return { range: `${impact.low} to ${impact.high}`, caption: `return on ad spend after ${impact.horizonDays} days (${confidence})` };
  }
  const money = (n: number) => (n === 0 ? formatMoney(0, currency) : `${n < 0 ? "−" : "+"}${formatMoney(Math.abs(n), currency)}`);
  if (impact.metric === "value") {
    return { range: `${money(impact.low)} to ${money(impact.high)}`, caption: `extra ${unit.one} value over ${impact.horizonDays} days (${confidence})` };
  }
  return { range: `${money(impact.low)} to ${money(impact.high)}`, caption: `cost per ${unit.one} after ${impact.horizonDays} days (${confidence})` };
}

// -- A refusal, as something to do --------------------------------------------------------------

export interface DecisionNotice {
  tone: "warn" | "bad";
  text: string;
  /**
   * What the merchant can do about it, when there is somewhere to go. The href is one of our own routes, never a
   * string from the api, so the card's link cannot carry a `javascript:` URI.
   */
  link?: { label: string; href: NoticeRoute };
}

const INTEGRATIONS = "/dashboard/integrations";
const RULES = "/dashboard/settings/autonomy";
type NoticeRoute = typeof INTEGRATIONS | typeof RULES;
const NOTHING_CHANGED = "That didn't go through. Nothing changed.";

/**
 * What "Check it again now" says when it did not finish the review. Honest: it never claims a change was made, and says
 * so when the review still could not finish (the api's own sentence, written for the merchant) or when the click was too soon.
 */
export function recheckNotice(err: unknown): DecisionNotice {
  const nothing = "Couldn't check that again just now. Nothing was changed on your account. Try again in a moment.";
  if (!(err instanceof ApiError)) return { tone: "bad", text: nothing };
  switch (err.code) {
    case "REVIEW_STILL_UNAVAILABLE":
    case "TOO_SOON":
    case "RATE_LIMITED":
      return { tone: "warn", text: err.message };
    case "NOT_AN_APPROVER":
      return { tone: "warn", text: "Only the approvers named for this business can ask for a change to be checked again." };
    case "NOT_WAITING":
      return { tone: "warn", text: "This change is no longer waiting for review. The list has been refreshed." };
    default:
      return { tone: "bad", text: err.status < 500 && err.message ? err.message : nothing };
  }
}

/**
 * The api's refusal of an answer, as a sentence and, where there is one, the place to fix it. The codes a refused apply
 * sends the decision back to `held` with (the person can clear them) each get their own words; the rest say what the
 * api said.
 */
export function decisionNotice(err: unknown, action: DecisionAction): DecisionNotice {
  if (!(err instanceof ApiError)) return { tone: "bad", text: NOTHING_CHANGED };
  switch (err.code) {
    case "NEEDS_REAUTH":
      return { tone: "warn", text: "Your ad account needs to be reconnected before this can run. Reconnect it, then approve again.", link: { label: "Reconnect", href: INTEGRATIONS } };
    case "NOT_CONNECTED":
      return { tone: "warn", text: "That ad account isn't connected. Reconnect it, then approve again.", link: { label: "Reconnect", href: INTEGRATIONS } };
    case "AD_ACCOUNT_NOT_AUTHORIZED":
    case "AD_ACCOUNT_FORBIDDEN":
      return { tone: "warn", text: "The ad account didn't allow this change. Check the access you gave Peakhour, then approve again.", link: { label: "Check the connection", href: INTEGRATIONS } };
    case "ADS_HALTED":
      return { tone: "warn", text: "Ads are paused for this business.", link: { label: "Change in Settings › Autonomy", href: RULES } };
    case "QUIET_HOURS":
      return { tone: "warn", text: "Will apply after quiet hours. Approve it again once they end." };
    case "BLACKOUT":
      return { tone: "warn", text: "A blackout date you set is in effect. Approve it again after it ends.", link: { label: "Change in Settings › Autonomy", href: RULES } };
    case "CHANNEL_DENIED":
      return { tone: "warn", text: "Your guardrails keep this channel off.", link: { label: "Change in Settings › Autonomy", href: RULES } };
    case "GOVERNOR_HOLD":
      return { tone: "warn", text: "Waiting for the platform to finish learning. Approve it again in a few days." };
    case "EXPIRED":
      return { tone: "bad", text: "This expired before it was answered, and nothing changed." };
    case "ALREADY_DECIDED":
      return { tone: "warn", text: "This was already answered. The list has been refreshed." };
    case "AD_ACCOUNT_REQUIRED":
      // The card's account choice can be missing if the ad connection could not be read just now, so say how to get it back.
      return { tone: "warn", text: "Choose which ad account this campaign runs in, then approve. If no choice shows, reload the page." };
    case "APPLY_INCOMPLETE":
      return { tone: "warn", text: "Part of the change was applied. Approve again to finish it." };
    case "NOT_UNDOABLE":
      return { tone: "warn", text: "Only a change that was applied can be undone." };
    case "NOT_AN_APPROVER":
      return { tone: "warn", text: "Only the approvers named for this business can approve or undo this" };
    case "UNDO_IN_PROGRESS":
      return { tone: "warn", text: "This change is already being undone" };
    case "UNDO_WINDOW_CLOSED":
      return { tone: "warn", text: "The 24-hour undo window has passed." };
    default:
      // The api's own sentence only for a refusal it wrote for the merchant (a 4xx); a server error says nothing of its insides.
      if (err.status < 500 && err.message) return { tone: "bad", text: err.message };
      return { tone: "bad", text: action === "undo" ? "That couldn't be undone. Check your campaigns." : NOTHING_CHANGED };
  }
}

// -- WhatsApp ----------------------------------------------------------------------------------

export interface WhatsAppPreview {
  header: string;
  body: string;
  buttons: string[];
  /** Spend decisions ask for a CONFIRM reply from a verified number before they run. */
  confirmNote?: string;
}

/**
 * How a decision reads as a WhatsApp utility message (plan 2.9). A preview built
 * from the decision's own words, not the sent message.
 */
export function whatsappPreview(d: DecisionView, businessName: string): WhatsAppPreview {
  return {
    header: `Decision for ${businessName}`,
    // Same words as the api's WhatsApp message: a launch whose ad account must be picked says where to pick it.
    body: `${d.title}.\n${d.summary}${d.adAccount?.required ? " Choose its ad account in Peakhour to approve it." : ""}`,
    buttons: d.kind === "creative_approval" ? ["Review", "Hold"] : ["Approve", "Hold", "Details"],
    confirmNote: isSpendDecision(d.kind) ? "To confirm, reply CONFIRM." : undefined,
  };
}

/**
 * A line under a suggestion that says what answering it does, for the kinds the engine proposes on its own (GG-1; a campaign launch, GG-1c). A new channel changes
 * nothing on the ad accounts: Peakhour waits for the merchant to connect it. A bidding change restarts the platform's learning, for a few days.
 */
export function suggestionNote(kind: DecisionKind): string | undefined {
  if (kind === "channel_add") return "Approving this changes nothing on your ad accounts. Connect the channel from Needs you when you are ready, and Peakhour will start with a small test.";
  if (kind === "experiment_winner") return "Approving keeps the winning version running and ends the other one. Nothing else changes.";
  if (kind === "bid_strategy") return "The platform learns again for a few days after a change like this, so Peakhour makes at most one a month for each campaign.";
  if (kind === "campaign_launch") return "Peakhour makes the campaign from an ad you have already approved. It starts paused and is switched on only once your goal owns it, and Undo pauses it: it is never deleted.";
  return undefined;
}
