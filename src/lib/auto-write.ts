/**
 * Automatic writing, in Peaks (Content Wave 2, W2-A): the settings card's data and wording.
 *
 * The api is `GET/PUT /v1/content/auto-write`. Every job is OFF until the merchant switches it on here AND sets one monthly limit for all of them: Peakhour writes
 * nothing on its own before that. NO PRICE IS TYPED HERE: every number on screen is the api's, which reads the rate card. A price that is null (no row) is said, never
 * shown as 0 or hidden. Peaks only: no currency figure beside a price. Automatic work only ever writes DRAFTS into Needs your OK; a person approves.
 */
import { formatDateLabel } from "@/lib/scheduler/format";
import { parseCap, peaksWord } from "@/lib/wordpress-ai-images";
import { fmtNum } from "@/lib/number-format";

export { parseCap, peaksWord };

export type AutoWriteJobKey = "weekly_plan" | "new_blog_post" | "new_product" | "sale_or_festival" | "recycle_top_post" | "fresh_recurring";

export interface AutoWriteJobStatus {
  job: AutoWriteJobKey;
  label: string;
  what: string;
  enabled: boolean;
  /** Today's price per draft; null when the api cannot price it. */
  pricePerDraftPeaks: number | null;
  acceptedPricePeaks: number | null;
  /** The price went up after they accepted: the job stays off until they accept again. */
  needsReaccept: boolean;
}

/** The weekly plan's own choices (free to change): the ISO weekday it is written on (1 Monday .. 7 Sunday) and how many drafts each week (1 to 7). The api sends the defaults when never set. */
export interface WeeklyPlanChoice {
  weekday: number;
  count: number;
}

export const WEEKDAYS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 7, label: "Sunday" },
];
export const PLAN_COUNTS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

/** The plan's line under the Weekly plan job: "Written every Monday, 3 drafts a week." */
export function weeklyPlanLine(c: WeeklyPlanChoice): string {
  const day = WEEKDAYS.find((d) => d.value === c.weekday)?.label ?? "Monday";
  return `Written every ${day}, ${c.count} ${c.count === 1 ? "draft" : "drafts"} a week.`;
}

/** The weekly plan's new ideas have their own price, accepted with the job: a Monday run that makes ideas costs this a week. Absent from an older api. */
export interface WeeklyIdeasPrice {
  /** What they accepted; null before they ever did. */
  acceptedPricePeaks: number | null;
  /** Today's price a week; null when the api cannot price it. */
  pricePeaks: number | null;
  /** The ideas price went up after they accepted: the plan stays off until they accept again. */
  needsReaccept: boolean;
}

/** How Peakhour treats one channel when it writes by itself: Off (writes nothing), Ask me first (waits in Needs your OK), Post by itself (scheduled on Calendar). */
export type ChannelMode = "off" | "ask" | "self";

/** One channel's row from the api. `connected: false` is stored but does nothing yet. `canSelf`: this person may choose Post by itself (owner or admin). */
export interface AutoWriteChannelRow {
  channel: string;
  name: string;
  connected: boolean;
  mode: ChannelMode;
  canSelf: boolean;
  /** The connections could not be read just now: `connected` is a placeholder, say the connection is unknown. */
  connectionUnknown?: boolean;
  /** The login exists and is stopped: say "Needs reconnecting", never "Not connected" (A3-13). */
  needsReconnect?: boolean;
}

export interface AutoWriteStatus {
  /** One row per channel Peakhour can write for, from the api's channel registry. Absent from an older api. */
  channels?: AutoWriteChannelRow[];
  /** May this person change anything on this card (owner or admin)? Absent from an older api: the host's own role check stands. */
  canChange?: boolean;
  /** Every connected channel is Off: automatic writing skips with a reason and charges nothing. */
  allChannelsOff?: boolean;
  /** The one monthly limit for every job; null until they set one. */
  monthlyCapPeaks: number | null;
  usedPeaks: number;
  remainingPeaks: number | null;
  month: string;
  weeklyPlan: WeeklyPlanChoice;
  weeklyIdeas?: WeeklyIdeasPrice;
  jobs: AutoWriteJobStatus[];
  /** At least one job is on AND a limit is set. */
  runs: boolean;
  /**
   * Automatic writing could not afford a draft and the wallet is still short (FU-5): jobs were skipped since `since`. Null (or absent from an older api) otherwise. This is the
   * empty-wallet case; the merchant's own monthly limit is `limitReached`, a different message.
   */
  pause?: AutoWritePause | null;
  /** The month's limit is reached: a job is on and none has room for another draft this month. */
  limitReached?: boolean;
}

export interface AutoWritePause {
  reason: "not_enough_peaks";
  /** ISO time of the first skip of this stretch. */
  since: string;
  /** How many jobs were skipped since then. */
  skipped: number;
}

export interface AutoWriteInput {
  monthlyCapPeaks?: number | null;
  jobs?: Partial<Record<AutoWriteJobKey, { enabled: boolean; acceptedPricePeaks?: number; acceptedIdeasPricePeaks?: number }>>;
  weeklyPlan?: Partial<WeeklyPlanChoice>;
  /** Channels to change; "ask" is the default. Post by itself is for an owner or admin. */
  channels?: Record<string, ChannelMode>;
}

/** What to send for ONE job being turned on: the draft price from this read, and for the weekly plan the new-ideas price from this read too (the api refuses either if it moved). */
export function acceptanceFor(status: Pick<AutoWriteStatus, "jobs" | "weeklyIdeas">, job: AutoWriteJobKey): { enabled: true; acceptedPricePeaks?: number; acceptedIdeasPricePeaks?: number } {
  const price = status.jobs.find((j) => j.job === job)?.pricePerDraftPeaks;
  const ideas = job === "weekly_plan" ? status.weeklyIdeas?.pricePeaks : null;
  return { enabled: true, ...(price != null ? { acceptedPricePeaks: price } : {}), ...(ideas != null ? { acceptedIdeasPricePeaks: ideas } : {}) };
}

/** A job is paused for a price: its draft price rose, or (the weekly plan) its new-ideas price did. */
export function needsReacceptFor(status: Pick<AutoWriteStatus, "weeklyIdeas">, j: Pick<AutoWriteJobStatus, "job" | "needsReaccept">): boolean {
  return j.needsReaccept || (j.job === "weekly_plan" && status.weeklyIdeas?.needsReaccept === true);
}

/** "New ideas every Monday · 40 Peaks a week": the weekly plan's second price, beside the draft price. Null when the api sent none. */
export function ideasPriceLine(weekday: number, pricePeaks: number | null | undefined): string | null {
  if (pricePeaks == null) return null;
  const day = WEEKDAYS.find((d) => d.value === weekday)?.label ?? "Monday";
  return `New ideas every ${day} · ${peaksWord(pricePeaks)} a week`;
}

/** The api refused because a price moved since the screen was read (409 PRICE_CHANGED): say the new price(s) and ask to accept again. Null for any other error. */
export function priceChangedMessage(err: unknown): string | null {
  const e = err as { code?: unknown; details?: { ideasPricePeaks?: unknown; pricePerDraftPeaks?: unknown } | null } | null;
  if (e?.code !== "PRICE_CHANGED") return null;
  const parts: string[] = [];
  if (typeof e.details?.ideasPricePeaks === "number") parts.push(`new ideas are now ${peaksWord(e.details.ideasPricePeaks)} a week`);
  if (typeof e.details?.pricePerDraftPeaks === "number") parts.push(`each draft is now ${peaksWord(e.details.pricePerDraftPeaks)}`);
  return `The price changed${parts.length ? `: ${parts.join(", and ")}` : ""}. Check it and turn it on again to accept.`;
}

/** Weeks in a month, as Peakhour reserves them: the Monday ideas are charged under the same monthly limit, about 4.35 times a month. */
export const WEEKS_PER_MONTH = 4.35;

/** What a month of the weekly plan's new ideas reserves from the limit, whole Peaks, rounded up; 0 when there is no ideas price. */
export function ideasMonthPeaks(weeklyPricePeaks: number | null | undefined): number {
  return weeklyPricePeaks != null && weeklyPricePeaks > 0 ? Math.ceil(weeklyPricePeaks * WEEKS_PER_MONTH) : 0;
}

/** The least a limit can be: the dearest draft plus one month of new ideas. */
export function limitFloor(dearestDraft: number, ideasMonth: number): number {
  return dearestDraft + ideasMonth;
}

/** Why a limit is too low: one draft, and (when the weekly plan is in play) a month of new ideas as well. */
export function limitBelowText(ideasMonth: number): string {
  return ideasMonth > 0 ? `The limit must cover one draft and a month of new ideas (about ${peaksWord(ideasMonth)}).` : AUTO_WRITE_COPY.limitBelowPrice;
}

/** How many drafts a limit covers at a price, whole drafts only. */
export function draftsCovered(capPeaks: number, pricePeaks: number): number {
  return pricePeaks > 0 ? Math.floor(capPeaks / pricePeaks) : 0;
}

/** The limit offered first: five drafts' worth. */
export function suggestedCap(pricePeaks: number): number {
  return Math.round(pricePeaks * 5);
}

export const CHANNEL_MODE_OPTIONS: ReadonlyArray<{ key: ChannelMode; label: string; meaning: string }> = [
  { key: "off", label: "Off", meaning: "Peakhour writes nothing for this channel by itself. Only a teammate's post can reach Needs your OK." },
  { key: "ask", label: "Ask me first", meaning: "What Peakhour writes waits in Needs your OK. Nothing goes out without your OK." },
  { key: "self", label: "Post by itself", meaning: "Goes straight to Calendar as Scheduled and never shows in Needs your OK. You can stop it on Calendar until it goes out. Owners and admins only." },
];

export const CHANNEL_COPY = {
  heading: "Per channel",
  ownersOnly: "Owners and admins only",
  notConnected: "Not connected yet. This is saved and starts when you connect it.",
  needsReconnect: "Needs reconnecting. This is saved and starts again when you reconnect it.",
  connectionUnknown: "Could not check whether this is connected. Your choice is saved.",
  allOff: "Every connected channel is Off, so Peakhour writes nothing by itself and charges nothing.",
  confirmTitle: "Post by itself on this channel?",
  confirmYes: "Yes, post by itself",
  confirmKeep: "Keep asking me first",
} as const;

/** The sentence under a channel's control: what its current mode means. */
export function channelMeaning(mode: ChannelMode): string {
  return CHANNEL_MODE_OPTIONS.find((o) => o.key === mode)?.meaning ?? "";
}

/** The confirm when a channel goes to Post by itself: what happens, in plain words. */
export function selfConfirmText(name: string): string {
  return `What Peakhour writes for ${name} will be scheduled on Calendar at the best time, without asking you first. You can stop a post on Calendar until it goes out. The monthly limit still applies, and a sale or price claim it cannot back still waits for your OK.`;
}

export const AUTO_WRITE_COPY = {
  title: "Automatic writing",
  intro: "Let Peakhour write drafts for you without being asked. Every job is off until you turn it on, and Peakhour never goes past the monthly limit you set. Nothing is posted: each draft waits for your OK.",
  on: "On",
  off: "Off",
  limitLabel: "Monthly limit for all automatic writing (Peaks)",
  saveLimit: "Save limit",
  noLimit: "No limit is set, so nothing is written automatically yet.",
  confirmTitle: "Turn this on?",
  yes: "Yes, turn on",
  no: "No",
  needsReaccept: "The price has changed, so this is paused. Check the new price and turn it on again.",
  reaccept: "Accept the new price",
  noPrice: "The price of a draft is not set yet, so this cannot be turned on.",
  adminOnly: "Changing this uses Peaks, so it takes an owner or admin.",
  loadFailed: "Automatic writing settings could not be loaded.",
  limitInvalid: "Enter a whole number of Peaks, 1 or more.",
  limitBelowPrice: "The limit must cover at least one draft.",
  planDay: "Day of the week",
  planCount: "Drafts each week",
  pausedTitle: "Paused: not enough Peaks.",
  topUp: "Add Peaks",
  limitReachedTitle: "Monthly limit reached",
  limitReachedNote: "Peakhour will not write more automatically this month. It starts again next month, or when you raise the limit.",
  planNote: "Each draft is charged only when it is written, and the monthly limit still applies. Changing this costs nothing.",
} as const;

/** "Each draft costs 225 Peaks, and only when the draft is written." */
export function priceLine(price: number | null): string | null {
  return price === null ? null : `Each draft costs ${peaksWord(price)}, and only when the draft is written.`;
}

/** "3 jobs were skipped since Fri, 20 Nov." Names the day as the rest of the page does (`formatDateLabel`), in the BUSINESS's time zone. ★With no zone (still being read, unreadable or unset) there is NO day: never the browser's zone and never UTC (owner 2026-12-23). */
export function pauseLine(p: Pick<AutoWritePause, "since" | "skipped">, timeZone: string | null): string {
  const d = new Date(p.since);
  const since = Number.isNaN(d.getTime()) || !timeZone ? null : formatDateLabel(d, timeZone);
  // a count that is missing or not a number is "1 job", never "NaN jobs"
  const n = Number.isFinite(p.skipped) ? Math.max(1, Math.floor(p.skipped)) : 1;
  const jobs = n === 1 ? "1 job was skipped" : `${n} jobs were skipped`;
  return since ? `${jobs} since ${since}.` : `${jobs}.`;
}

/** "Used this month: 450 of 5,000 Peaks." */
export function usageLine(s: Pick<AutoWriteStatus, "usedPeaks" | "monthlyCapPeaks">): string | null {
  return s.monthlyCapPeaks === null ? null : `Used this month: ${fmtNum(s.usedPeaks)} of ${peaksWord(s.monthlyCapPeaks)}.`;
}

/** The one plain sentence in the confirmation: the job, the price, the limit, and that nothing posts without an OK. */
export function confirmSentence(label: string, price: number, cap: number, ideasLine?: string | null, ideasMonth = 0): string {
  const n = draftsCovered(Math.max(0, cap - ideasMonth), price);
  const after = ideasMonth > 0 ? `, after about ${peaksWord(ideasMonth)} a month for new ideas,` : "";
  return `${label}: each draft costs ${peaksWord(price)}, charged only when the draft is written.${ideasLine ? ` ${ideasLine}.` : ""} Peakhour will stop at ${peaksWord(cap)} a month, which is${after} ${n} ${n === 1 ? "draft" : "drafts"}. Nothing is posted until you say OK.`;
}

/** The api's own sentence when it sent one, else a next step: never a bare code. */
export function autoWriteErrorMessage(err: unknown): string {
  const m = (err as { message?: unknown } | null)?.message;
  return typeof m === "string" && m.trim() ? m : "That did not work. Check your connection and try again.";
}
