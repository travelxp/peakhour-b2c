/**
 * The Started page's words and links (Console redesign phase 4, lane G8). Pure: the page renders what the api recorded for each channel (`plan.start.channels[]`), and this
 * says it in plain words. Nothing here invents a state: a channel the record does not mention is not shown as anything, a review state the channel did not report says so, and a
 * Fix link exists only where the api named one.
 */

import { CHANNEL_WORDS, goalByKey, type CampaignPlan, type PlanChannelResult, type PlanFix } from "@/lib/api/campaign-plan";
import type { SettingsChannelKey } from "@/lib/channel-settings-spec";

/** Who is speaking when a PLATFORM refuses: the apps' names as the merchant knows them ("Instagram and Facebook says: ..."), never the company's. */
export const channelSpeaker = (c: SettingsChannelKey): string => CHANNEL_WORDS[c];

/** A channel's review state in plain words. Unknown tokens are said as they came (lower-cased, spaced), never relabelled as approved. */
export function reviewWords(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const k = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  switch (k) {
    case "approved": case "accepted": case "active": case "enabled": case "eligible": return "Approved and ready to show";
    case "pending_review": case "in_review": case "under_review": case "in_process": case "pending": case "review": return "In review. It cannot show until the channel approves it";
    case "disapproved": case "rejected": case "denied": case "circumventing_review": return "Not approved by the channel";
    case "with_issues": case "limited": case "limited_by_policy": return "Approved with limits";
    case "paused": case "campaign_paused": case "adset_paused": return "Paused";
    default: return k.replace(/_/g, " ");
  }
}

/** What the page says once the server's cutoff for a Start has passed and the api has not finalised it yet: the page keeps checking, it never calls the Start failed on its own. */
export const START_SLOW_LINE = "Taking longer than usual. This page keeps checking and updates when Start finishes.";

/** Older api reads carry no `start.deadline`: the cutoff the api uses for a Start is a quarter of an hour from its `at`. Used ONLY when the read carries no deadline. */
const FALLBACK_DEADLINE_MS = 15 * 60_000;

/**
 * ★THE SERVER'S TIME (round 9): the api's clock when it answered (`serverNow`) plus the time that has passed here since the read arrived. The person's own clock only measures the gap, so a clock that is
 * wrong, or a time zone that differs, cannot decide whether a Start is late. A read with no `serverNow` (an older api) falls back to the local time.
 */
export function serverTime(plan: Pick<CampaignPlan, "serverNow">, receivedAt: number, localNow: number): number {
  const s = plan.serverNow ? Date.parse(plan.serverNow) : NaN;
  return Number.isFinite(s) ? s + Math.max(0, localNow - receivedAt) : localNow;
}

/** The moment (server time) the api finalises this Start as interrupted, or undefined when the record has neither a deadline nor a readable `at`. */
export function startDeadline(plan: Pick<CampaignPlan, "start">): number | undefined {
  const d = plan.start?.deadline ? Date.parse(plan.start.deadline) : NaN;
  if (Number.isFinite(d)) return d;
  const at = plan.start?.at ? Date.parse(plan.start.at) : NaN;
  return Number.isFinite(at) ? at + FALLBACK_DEADLINE_MS : undefined;
}

/**
 * ★THE ONE QUESTION "IS START STILL RUNNING?" (every screen asks this, none re-derives it). It is the plan's STATUS and nothing else: while the status is `starting` the editor and Start stay locked until the api
 * finalises the plan (`started` or `start_failed`), whatever any clock says. A final status is never running.
 */
export function startRunning(plan: Pick<CampaignPlan, "status">): boolean {
  return plan.status === "starting";
}

/**
 * A Start that is running but past the server's cutoff (`now` is SERVER time: `serverTime`): the page says "Taking longer", keeps the plan read-only and keeps asking, slowly, until the api says how it ended.
 * A record with no deadline and no readable `at` counts as stalled. It is still running: this only changes the words and the pace.
 */
export function startStalled(plan: Pick<CampaignPlan, "status" | "start">, now: number): boolean {
  if (!startRunning(plan)) return false;
  const deadline = startDeadline(plan);
  return deadline === undefined || now >= deadline;
}

/** A campaign the start made may be live or paused-but-present (started, created paused, or a rollback that failed): the audience choice and the plan stay locked for it. ONE rule for the lock and the exclusion lines. */
export function mayBeLive(plan: Pick<CampaignPlan, "start">): boolean {
  return (plan.start?.channels ?? []).some((c) => c.state === "started" || c.state === "created_paused" || c.state === "rollback_failed");
}

/**
 * The channel's refusal line. Only a refusal the platform itself sent ("source: platform") is put in the platform's mouth: "Instagram and Facebook says: ...". Peakhour's own checks
 * (a missing ad, a limit, a declaration) are Peakhour's sentence as it stands, and a record with no source is read as Peakhour's. Undefined when the record has no message.
 */
export function refusalLine(c: Pick<PlanChannelResult, "channel" | "state" | "message"> & { source?: PlanChannelResult["source"] }): string | undefined {
  const m = c.message?.trim();
  if (!m) return undefined;
  if (c.source === "platform" && (c.state === "refused" || c.state === "needs" || c.state === "not_available")) return `${channelSpeaker(c.channel)} says: ${m}`;
  return m;
}

/** The review state of one campaign's ads, read live: the worst thing any ad reports wins (a rejected ad is not hidden by an approved one). Undefined when no ad reports one. */
export function reviewOfAds(ads: ReadonlyArray<{ status: string; effectiveStatus?: string; reviewFeedback?: string[] }>): string | undefined {
  const words = ads.map((a) => (a.reviewFeedback?.length ? "disapproved" : (a.effectiveStatus ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_"))).filter(Boolean);
  if (words.length === 0) return undefined;
  for (const bad of ["disapproved", "rejected", "circumventing_review", "with_issues", "limited"]) if (words.includes(bad)) return bad;
  for (const wait of ["pending_review", "in_process", "review", "under_review"]) if (words.includes(wait)) return wait;
  return words[0];
}

/** What the channel made, in words: how many campaigns, whether it is running, and its share of the budget. */
export function createdWords(c: PlanChannelResult, money: (n: number) => string): string | undefined {
  const n = Math.max(campaignIdsOf(c).length, c.platformCampaignId ? 1 : 0);
  const made = c.state === "started" || c.state === "created_paused" || c.state === "rolled_back" || c.state === "rollback_failed";
  if (!made || n === 0) return undefined;
  const what = n === 1 ? "1 campaign" : `${n} campaigns`;
  const run = c.state === "started" ? "running" : c.state === "rolled_back" ? "paused again" : c.state === "rollback_failed" ? "may still be running" : "made paused";
  return `${what}, ${run}${c.budget !== undefined ? `, ${money(c.budget)} for this channel` : ""}`;
}

/** Every campaign row the channel made, the first from `campaignId` when the api sent no list. */
export function campaignIdsOf(c: Pick<PlanChannelResult, "campaignId" | "campaignIds">): string[] {
  if (c.campaignIds && c.campaignIds.length > 0) return c.campaignIds;
  return c.campaignId ? [c.campaignId] : [];
}

/**
 * The ids a campaign page opens by. Meta and X pages read the platform's own campaign list, so they open by the platform id when Start recorded one; the other channels' pages read
 * Peakhour's own campaign rows, so they open by row id (Google may have several).
 */
export function openIdsOf(c: Pick<PlanChannelResult, "channel" | "campaignId" | "campaignIds" | "platformCampaignId">): string[] {
  if ((c.channel === "meta" || c.channel === "x") && c.platformCampaignId) return [c.platformCampaignId];
  return campaignIdsOf(c);
}

/** The page of one campaign made from a plan. Every channel is opened with its key, so the page reads the right channel's routes. */
export function campaignHref(channel: SettingsChannelKey, id: string): string {
  return `/dashboard/growth/campaigns/${encodeURIComponent(id)}?channel=${channel}`;
}

const PLAN_PATH = "/dashboard/growth/campaigns/new/plan";
const SECTION: Record<Exclude<PlanFix["target"], "settings" | "connect">, string> = { landing: "plan-landing", ads: "plan-ads", dates: "plan-budget", budget: "plan-budget", goal: "plan-goal" };

/** The one place to fix what a channel said: a row of the channel's settings, a section of the plan, or the channel's connection. Undefined when the api named none. */
export function fixHref(planId: string, c: Pick<PlanChannelResult, "channel" | "fix">): string | undefined {
  const fix = c.fix;
  if (!fix) return undefined;
  const base = `${PLAN_PATH}?draft=${encodeURIComponent(planId)}`;
  if (fix.target === "connect") return "/dashboard/integrations";
  if (fix.target === "settings") return `${base}&tab=${c.channel}${fix.settingKey ? `&setting=${encodeURIComponent(fix.settingKey)}` : ""}#plan-settings`;
  return `${base}#${SECTION[fix.target]}`;
}

/** The words for a Fix link, by where it goes. A setting is named by its row's label when it is known ("Fix: Locations"). */
export function fixLabel(fix: PlanFix, settingLabel?: string): string {
  switch (fix.target) {
    case "settings": return settingLabel ? `Fix: ${settingLabel}` : "Fix the setting";
    case "landing": return "Add the landing page";
    case "ads": return "Choose the ads";
    case "dates": return "Change the dates";
    case "budget": return "Change the budget";
    case "goal": return "Change the goal";
    case "connect": return "Fix the connection";
  }
}

/** A channel can be retried on its own: the plan's start did not finish, the api says so for this channel, and the channel is one the plan asked for. */
export function canRetryChannel(plan: Pick<CampaignPlan, "status">, c: Pick<PlanChannelResult, "retryable" | "state">): boolean {
  return plan.status === "start_failed" && c.retryable === true;
}

/**
 * The headline for what Start left, from the channels themselves: it never says "nothing is spending" while a channel is running (a retry can start one channel at a time).
 * With no channel record it says nothing was started.
 */
/** `now` is SERVER time (`serverTime`); with none given the Start is not yet late. */
export function startedHeadline(plan: Pick<CampaignPlan, "status" | "start">, now: number = 0): string {
  // ★A START THAT IS RUNNING SAYS SO BEFORE ANYTHING ELSE: its channels are empty until the first one answers, and "nothing has been created" would be wrong. Past the server's cutoff it says it is taking longer.
  if (startStalled(plan, now)) return START_SLOW_LINE;
  if (startRunning(plan)) return "Starting now. This page updates when each channel answers.";
  const lead = plan.start?.outcome === "interrupted" ? "Start was interrupted before it finished. " : "";
  return lead + channelsHeadline(plan);
}

function channelsHeadline(plan: Pick<CampaignPlan, "start">): string {
  const ch = plan.start?.channels ?? [];
  const running = ch.filter((c) => c.state === "started");
  const wait = ch.filter((c) => c.state !== "started");
  if (ch.length === 0) return "Nothing has been created from this plan.";
  if (wait.length === 0) return "Your campaign is created on every channel you chose.";
  const live = ch.some((c) => c.state === "rollback_failed");
  const names = (list: PlanChannelResult[]) => list.map((c) => CHANNEL_WORDS[c.channel]).join(" and ");
  // ★A channel that may still be spending comes first: "retry it" would be wrong for it, so even when another channel runs the page says to pause it.
  if (live && running.length > 0) return `Running on ${names(running)}, and ${names(ch.filter((c) => c.state === "rollback_failed"))} could not be paused, so it may be spending. Pause it in Campaigns before anything else is retried.`;
  if (running.length > 0) return `Running on ${names(running)}. ${names(wait)} ${wait.length === 1 ? "has" : "have"} not started: fix what it said and retry it, and the rest keep running.`;
  if (live) return "A channel could not be paused again, so it may still be spending. Pause it in Campaigns.";
  // From the channels themselves, never the plan's outcome word: a paused campaign (rolled back, or refused after it was made) is the reason "nothing was created" would be wrong.
  const paused = ch.some((c) => c.state === "rolled_back" || c.state === "created_paused" || c.campaignId !== undefined || (c.campaignIds?.length ?? 0) > 0);
  return paused
    ? "One channel could not start, so what was made is paused. Nothing is spending. Fix what it said and retry that channel."
    : "Nothing was created and nothing is spending. Fix what each channel needs, then start again.";
}

/**
 * "What happens next" for a plan Start left behind, in plain words and only what is true of the record: the end date it runs to, what watches it, and where its results land.
 * A plan with no channel running says nothing is running (never promises a result for a start that did not happen).
 */
export function nextWords(plan: Pick<CampaignPlan, "status" | "endDate" | "stockGuard" | "rebalance" | "start"> & { holdout?: boolean; holdoutRegion?: unknown; brief?: { goal: string } }): string[] {
  const running = plan.start?.channels.some((c) => c.state === "started") ?? false;
  const paused = plan.start?.channels.some((c) => c.state === "created_paused") ?? false;
  if (!running && !paused) return [];
  const out: string[] = [];
  if (running) out.push(`It runs until ${plan.endDate}, or until you pause it.`);
  if (running) out.push(`The first spend, clicks and ${goalByKey(plan.brief?.goal).result} show on Campaigns once the channels report them, usually by the next day.`);
  if (paused) out.push("A campaign made paused stays paused until you switch it on.");
  if (running && plan.stockGuard) out.push("Peakhour pauses it if the products run low on stock, and tells you here with an Undo for 24 hours.");
  if (running && plan.rebalance) out.push("Each week Peakhour moves budget toward the channel that brings results at the lower cost, and records every move.");
  if (running) out.push(`When it ends, how it did shows here and on each campaign's Overview${plan.holdout && plan.holdoutRegion && plan.start?.holdoutKept ? ", with the region you held back as the comparison, so you see what the ads caused" : ""}.`);
  return out;
}

/**
 * What Start did about leaving out recent buyers, one line per channel (keyed by the channel), in the api's own words (it already says where a channel cannot take a customer list).
 * A plan that opted out shows its "off" line (the api records one on every channel it was asked about). Nothing unless a campaign was made and may be live (started, created paused or a failed rollback): a rolled-back or nothing-created start says nothing about exclusions.
 */
export function exclusionLines(plan: Pick<CampaignPlan, "start">): Array<{ channel: string; message: string }> {
  if (!mayBeLive(plan)) return [];
  return (plan.start?.exclusions ?? []).filter((e) => e.message.trim() !== "").map((e) => ({ channel: e.channel, message: e.message }));
}
