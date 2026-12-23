/**
 * INBOX (Console redesign, approved 2026-12-17): the ONE line above the reply box. Pure decisions, tested; the markup is `components/inbox/reply-line.tsx`.
 *
 * The line says who is replying and offers the one action that fits (Take over, or Hand back). Something more urgent takes its place: an order request
 * waiting for a decision, a request that did not go through, the offer to make address changes automatic, the offer to save an answer, and, only in the
 * last two hours of the 24-hour window, the time left to reply. It replaces the "With a person" banner, the Take over bar, the "What the shopper needs"
 * note and the window badge.
 */

import { DEFAULT_TEAM_TIME_ZONE, knownTeamTimeZone } from "@/lib/team-time-zone";
import type { MarkStorage } from "@/lib/inbox-view";

/** Every time shown to the team is in ONE zone (the business's, else India time): see `lib/team-time-zone.ts`. */
export const TEAM_TIME_ZONE = DEFAULT_TEAM_TIME_ZONE;

/** "11:04 am" in India time, for a moment given as an ISO string or a number. Empty for something that is not a time. */
export function istClock(at: string | number | null | undefined): string {
  const t = typeof at === "number" ? at : at ? Date.parse(at) : NaN;
  const timeZone = knownTeamTimeZone();
  // ★NO ZONE, NO TIME (never UTC): the screen says the zone is unset or could not be read
  if (!Number.isFinite(t) || !timeZone) return "";
  return new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone }).toLowerCase();
}

/** "17 Dec, 11:04 am" for another day than today, else the clock alone; in India time. */
export function istSince(at: string | number | null | undefined, now: number): string {
  const t = typeof at === "number" ? at : at ? Date.parse(at) : NaN;
  const timeZone = knownTeamTimeZone();
  if (!Number.isFinite(t) || !timeZone) return "";
  const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone });
  if (day(t) === day(now)) return istClock(t);
  return `${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone })}, ${istClock(t)}`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** The countdown shows only when this little is left of the 24 hours. */
export const WINDOW_WARNING_MS = 2 * HOUR;

/**
 * The reply time left, only while it is running out: null while more than 2 hours remain, and null once it is over (the box says so then).
 * `by` is the clock time in India time. The minutes round DOWN, so the line never promises a minute the api will refuse.
 */
export function windowRunningOut(endsAt: string | null | undefined, now: number): { by: string; left: string } | null {
  const end = endsAt ? Date.parse(endsAt) : NaN;
  if (!Number.isFinite(end)) return null;
  const left = end - now;
  if (left <= 0 || left > WINDOW_WARNING_MS) return null;
  const minutes = Math.floor(left / MINUTE);
  const words = left >= HOUR ? `${Math.floor(left / HOUR)} hour${Math.floor(left / HOUR) === 1 ? "" : "s"}${minutes % 60 ? ` ${minutes % 60} minute${minutes % 60 === 1 ? "" : "s"}` : ""}` : minutes >= 1 ? `${minutes} minute${minutes === 1 ? "" : "s"}` : "under a minute";
  return { by: istClock(end), left: `${words} left.` };
}

/** How long the customer has waited, short: "now", "42m", "2h 20m", "1d 2h". Rounds down. */
export function waitedLabel(ms: number): string {
  if (!Number.isFinite(ms) || ms < MINUTE) return "now";
  const m = Math.floor(ms / MINUTE);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d}d ${h % 24}h` : `${d}d`;
}

/** The short "38m left" on a list row while the 24 hours are running out (same rule and rounding as the line above the box). */
export function windowLeftShort(endsAt: string | null | undefined, now: number): string | null {
  const end = endsAt ? Date.parse(endsAt) : NaN;
  if (!Number.isFinite(end)) return null;
  const left = end - now;
  if (left <= 0 || left > WINDOW_WARNING_MS) return null;
  return left < MINUTE ? "<1m left" : `${waitedLabel(left)} left`;
}

export type ReplyLineKind = "request" | "request_failed" | "request_unknown" | "auto_offer" | "teach" | "window" | "ai" | "team" | "me" | "person";

export interface ReplyLineInput {
  request: "waiting" | "failed" | "unknown" | null;
  autoOffer: boolean;
  teach: boolean;
  windowRunningOut: boolean;
  /** Who holds the conversation. */
  who: "ai" | "team" | "me" | "person";
}

/** The most urgent thing first. */
export function chooseReplyLine(i: ReplyLineInput): ReplyLineKind {
  if (i.request === "waiting") return "request";
  if (i.request === "failed") return "request_failed";
  if (i.request === "unknown") return "request_unknown";
  // ★THE COUNTDOWN OUTRANKS THE OFFERS: a question can wait, the last two hours of the window cannot, and Hand back lives on this line too
  if (i.windowRunningOut) return "window";
  if (i.autoOffer) return "auto_offer";
  if (i.teach) return "teach";
  return i.who;
}

/**
 * Who holds a WhatsApp-mount thread: the assistant (`active`), a person (`escalated` by a named teammate), or the team once the assistant handed it
 * over and nobody picked it up (`escalated`, no one named). An api that does not name who (an older deploy) is read as the team, never as "you".
 */
export function whoHolds(t: { status: string; escalatedBy?: string | null }, currentUserId: string | null): { who: "ai" | "team" | "me" | "person"; by: string | null; mine: boolean } {
  if (t.status !== "escalated") return { who: "ai", by: null, mine: false };
  if (typeof t.escalatedBy === "string" && t.escalatedBy) return { who: "me", by: t.escalatedBy, mine: Boolean(currentUserId && t.escalatedBy === currentUserId) };
  // ★an api that does not say who (`escalatedBy` absent, not null) is "a person", never the team-handover wording: that would claim what we do not know
  if (t.escalatedBy === undefined) return { who: "person", by: null, mine: false };
  return { who: "team", by: null, mine: false };
}

/** "Needs: bulk price for 12 hampers" from the assistant's note; a plain "a reply" when it left none. */
export function needsWords(note: string | null | undefined): string {
  const t = (note ?? "").replace(/\s+/g, " ").trim();
  return t || "a reply";
}

// ── the offer to make address changes automatic ───────────────────────────────────────────────────────────────────────

/** "Not now" hides the offer this long. */
export const AUTO_OFFER_SNOOZE_MS = 30 * 24 * HOUR;

export const autoOfferKey = (businessId: string | null | undefined): string => `peakhour.inbox.autoAddressOffer.v1:${businessId ?? "none"}`;

/** Whether "Not now" was pressed for this business within the last 30 days. Storage that is missing or throws means "not snoozed". */
export function offerSnoozed(storage: Pick<MarkStorage, "getItem"> | null, businessId: string | null | undefined, now: number): boolean {
  try {
    const raw = storage?.getItem(autoOfferKey(businessId));
    const until = raw ? Number(raw) : NaN;
    return Number.isFinite(until) && until > now;
  } catch {
    return false;
  }
}

export function snoozeOffer(storage: MarkStorage | null, businessId: string | null | undefined, now: number): void {
  try {
    storage?.setItem(autoOfferKey(businessId), String(now + AUTO_OFFER_SNOOZE_MS));
  } catch {
    // a blocked storage only means the question may come back sooner
  }
}

/**
 * Whether the question "change addresses automatically next time?" follows an Allow. Only an owner or admin is asked (the setting is theirs), only for
 * an address (a cancel or a refund always asks, and can never be made automatic), only for a WhatsApp request (a website request always waits), only
 * when the switch is known to be off, and not within 30 days of "Not now".
 */
export function offersAutomaticAddress(a: { kind: string; channel: string; decision: string; admin: boolean; settingOn: boolean | null; snoozed: boolean }): boolean {
  return a.decision === "once" && a.kind === "address" && a.channel === "whatsapp" && a.admin && a.settingOn === false && !a.snoozed;
}
