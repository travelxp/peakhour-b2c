import { dayLabel, effectiveAt, joinWords, timeProblem, whenLabel } from "@/lib/content-needs-ok";
import { wallToInstant } from "@/lib/zoned-time";
import type { NeedsOkChannel } from "@/hooks/use-needs-ok";
import type { NewsSource, Reliability, SourceRole } from "./news-api";

/** Pure words and times for the News page. */

export const ROLE_WORDS: Record<SourceRole, string> = { main: "Main source", same: "Says the same", checked: "Checked against" };
export const RELIABILITY_WORDS: Record<Reliability, string> = { very: "Very reliable", reliable: "Reliable", unproven: "Not proven yet" };

/** "28 Nov" on the business's clock. */
export function shortDate(iso: string | null, zone: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "short" }).format(d);
}

/** The line under a source's name: its headline, then the day. "“Early start” · 28 Nov". Empty parts are left out. */
export function sourceLine(s: Pick<NewsSource, "headline" | "publishedAt">, zone: string): string {
  return [s.headline ? `“${s.headline}”` : "", shortDate(s.publishedAt, zone)].filter(Boolean).join(" · ");
}

/** "3 sources agree", or null when fewer than two sources are saved (there is nothing to agree). */
export function agreeLabel(n: number): string | null {
  return n >= 2 ? `${n} sources agree` : null;
}

/** "Waiting for your OK · expires Fri": the day it stops being useful, on the business's clock. */
export function expiryLabel(expiresAt: string, zone: string): string {
  const day = dayLabel(expiresAt, zone).split(" ")[0];
  return day ? `Waiting for your OK · expires ${day}` : "Waiting for your OK";
}

/** The story's paragraphs (blank lines split them; a single newline stays inside one). */
export function paragraphs(text: string): string[] {
  return text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

export type Spread = "best" | "same" | "turn";
export interface TimeInput {
  channels: readonly Pick<NeedsOkChannel, "channel" | "at" | "suggestedAt">[];
  now: Date;
  zone: string;
  /** "best": each channel's own suggested time; "pick": the one day and time the person typed (`YYYY-MM-DDTHH:mm`). */
  mode: "best" | "pick";
  pick: string;
  /** A time typed for one channel with Change time (`YYYY-MM-DDTHH:mm`). Wins over everything else. */
  overrides: Readonly<Record<string, string>>;
  /** With more than one channel: each at its own best time, all at the earliest, or one an hour after the other. */
  spread: Spread;
}
export const TURN_GAP_MS = 3_600_000;

/**
 * The time each chosen channel goes out, as ISO strings (null when there is none to offer). Pure.
 *  - best + best: every channel at its own suggested time; same: every channel at the earliest; turn: the earliest, then an hour apart in best-time order.
 *  - pick: the typed time is the anchor for every channel (best behaves as same); turn adds an hour per channel.
 *  - A time typed for one channel always wins.
 */
export function planTimes(i: TimeInput): Array<{ channel: string; at: string | null }> {
  const own = i.channels.map((c) => ({ channel: c.channel, at: effectiveAt(c, i.now) }));
  const anchorPick = i.mode === "pick" ? wallToInstant(i.pick, i.zone) : null;
  let base: Array<{ channel: string; at: string | null }>;
  if (i.mode === "pick") {
    base = own.map((c, n) => ({ channel: c.channel, at: anchorPick && i.spread === "turn" ? new Date(new Date(anchorPick).getTime() + n * TURN_GAP_MS).toISOString() : anchorPick }));
  } else {
    const times = own.map((c) => (c.at ? new Date(c.at).getTime() : null)).filter((t): t is number => t !== null);
    const earliest = times.length === own.length && times.length > 0 ? Math.min(...times) : null;
    if (i.spread === "best" || own.length < 2) base = own;
    else if (i.spread === "same") base = own.map((c) => ({ channel: c.channel, at: earliest === null ? null : new Date(earliest).toISOString() }));
    else {
      const order = [...own].sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));
      base = own.map((c) => ({ channel: c.channel, at: earliest === null ? null : new Date(earliest + order.findIndex((o) => o.channel === c.channel) * TURN_GAP_MS).toISOString() }));
    }
  }
  return base.map((b) => {
    const typed = i.overrides[b.channel];
    return typed ? { channel: b.channel, at: wallToInstant(typed, i.zone) } : b;
  });
}

/** The first thing wrong with the times, in words, or null. Checks only what the person typed; the api checks the rest. */
export function timesProblem(i: Pick<TimeInput, "mode" | "pick" | "overrides" | "zone" | "now">, usefulUntil: string | null): string | null {
  if (i.mode === "pick") {
    const w = timeProblem(i.pick, i.zone, usefulUntil, i.now);
    if (w) return w;
  }
  for (const v of Object.values(i.overrides)) {
    const w = timeProblem(v, i.zone, usefulUntil, i.now);
    if (w) return w;
  }
  return null;
}

/** "Fri, 9:30 am" for the Approve button; the several-time case says "N times". */
export function approveWhen(times: ReadonlyArray<{ at: string | null }>, zone: string, now: Date): string {
  const ats = times.map((t) => t.at).filter((t): t is string => !!t);
  if (ats.length === 0 || ats.length < times.length) return "";
  const first = [...ats].sort()[0]!;
  return ats.every((a) => a === first) ? whenLabel(first, zone, now) : `${whenLabel(first, zone, now)} and later`;
}

/** "LinkedIn, X and Instagram" as the public line under the box. */
export function publicLine(names: readonly string[], remind: boolean): string {
  if (names.length === 0) return "Choose a channel to post on.";
  return remind
    ? `You get the text and a reminder on ${joinWords(names)}. Peakhour posts nothing itself.`
    : `It will be posted in public on ${joinWords(names)} exactly as you see it above.`;
}
