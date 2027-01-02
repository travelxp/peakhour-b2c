import { csvCell } from "@/lib/csv-cell";
import { fmtNum } from "@/lib/number-format";
import type { ChargeLine } from "@/lib/charge-record";

/**
 * The words and shapes of the two Peaks record pages, "Every charge" and "Monthly summary" (owner approved the drawing 2027-01-01). The rules (what a
 * line is, how a month adds up) live in the api: `services/peaks/charge-ledger.ts` and `monthly-summary.ts`.
 */

export type PeaksArea = "content" | "support" | "studio" | "commerce" | "growth" | "presence";
/** The Console's name for each area: "support" is the Inbox. */
export const AREA_LABELS: Record<PeaksArea, string> = { content: "Content", support: "Inbox", studio: "Studio", commerce: "Commerce", growth: "Growth", presence: "Presence" };
export const areaLabel = (area: string | null | undefined): string => AREA_LABELS[area as PeaksArea] ?? "Other";

export type StarterKind = "person" | "peakhour" | "shopper" | "support" | "plan";
const STARTER_WORDS: Record<StarterKind, string> = { person: "A team member", peakhour: "Peakhour by itself", shopper: "A shopper", support: "Peakhour support", plan: "Your plan" };
export const starterWords = (by: { kind: string | null; name?: string } | undefined): string => (by?.kind ? (by.name ?? STARTER_WORDS[by.kind as StarterKind] ?? "Not recorded") : "Not recorded");

export interface RecordLine extends Omit<ChargeLine, "kind" | "status"> {
  kind: ChargeLine["kind"] | "free" | "added" | "not_charged";
  /** `stopped`: a person stopped the job, and it is charged. `not_charged`: it failed on our side before it was charged. */
  status: ChargeLine["status"] | "free" | "stopped" | "not_charged";
  area?: PeaksArea | null;
  quoted?: number;
  businessName?: string | null;
  scope?: "business" | "account" | "unknown";
  startedBy?: { kind: string | null; name?: string };
  estimated?: true;
}

export interface RecordPage {
  charges: RecordLine[];
  next: string | null;
  completeFrom?: string;
  partialBefore?: true;
  added?: { plan: string; packs: "ok" | "incomplete" | "unavailable" };
}

export type MonthEnd =
  | { state: "read"; remaining: number; monthlyPeaks: number; topUpBalance: number; readAt: string; onTime: boolean; renewed?: { peaks: number; on: string }; startedAt?: string }
  | { state: "not_recorded" };

export interface MonthlySummary {
  month: string;
  timeZone: string;
  running: boolean;
  completeFrom?: string;
  partialBefore?: true;
  businesses: Array<{ id: string; name: string }> | null;
  totals: { charged: number; givenBack: number; givenBackLines: number; used: number; pieces: number; byPerson: number; estimated: boolean } | null;
  freeJobs: number | null;
  /** What the month left, as recorded at its turn. `null`: it could not be read. Absent when narrowed to a business. */
  monthEnd?: MonthEnd | null;
  /** `plan` null with `planStatus` "unavailable" could not be read; otherwise it was not recorded. */
  added?: { plan: number | null; planStatus?: string; bought: number | null; packsStatus?: "ok" | "incomplete" | "unavailable"; bonus: number | null };
  byBusiness: Array<{ id: string | null; scope: "business" | "account" | "unknown"; name: string | null; peaks: number }> | null;
  byStarter: Array<{ kind: string | null; name?: string; peaks: number }> | null;
  byArea: Array<{ area: PeaksArea | null; peaks: number }> | null;
  jobs: Array<{ useCase: string | null; name: string; area: PeaksArea | null; times: number; peaks: number; previousTimes: number | null }> | null;
  previous: { month: string; used: number; pieces: number } | null;
  priceChanges: Array<{ useCase: string; job: string; kind: "lowered" | "went_up" | "announced"; oldPeaks: number; newPeaks: number; date: string; started?: true; why?: string }> | null;
  earlier: Array<{ month: string; used: number; pieces: number; bought: number | null; boughtUnread?: true; partial: boolean }> | null;
}

// ── Months and days, on the business's calendar ──

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** "2026-12" in `timeZone` for the instant `at`. */
export function monthIn(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "2-digit", timeZone }).formatToParts(at);
  const of = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${of("year")}-${of("month")}`;
}

/** "December 2026"; `short`: "December". */
export function monthName(month: string, short = false): string {
  return new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", ...(short ? {} : { year: "numeric" }), timeZone: "UTC" });
}

/** "31 Dec" for a "YYYY-MM-DD" date. */
export function dayName(ymd: string): string {
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function lineDay(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone });
}
export function lineClock(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
}

// ── Every charge ──

export interface RecordFilters {
  month: string;
  business: string;
  area: string;
  startedBy: string;
  kind: string;
  q: string;
}

/** The query of the record's route and its download. "All" of a filter is left out. With no Kind chosen, free work and Peaks added are listed too. */
export function recordParams(f: RecordFilters): Record<string, string> {
  return {
    month: f.month,
    ...(f.business ? { business: f.business } : {}),
    ...(f.area ? { area: f.area } : {}),
    ...(f.startedBy ? { startedBy: f.startedBy } : {}),
    ...(f.kind ? { kind: f.kind } : { include: "free,added" }),
    ...(f.q.trim() ? { q: f.q.trim() } : {}),
  };
}

export interface RecordRow {
  key: string;
  /** More than one: a day of the same work that Peakhour or shoppers started, shown as one line. */
  lines: RecordLine[];
}

const byItself = (l: RecordLine) => l.kind === "charge" && l.status === "charged" && (l.startedBy?.kind === "peakhour" || l.startedBy?.kind === "shopper");

/** What of the "Added" lines could be read, over EVERY page loaded: a later page that failed is not hidden by a first that did not. */
export function addedSources(pages: RecordPage[]): RecordPage["added"] {
  const all = pages.flatMap((p) => (p.added ? [p.added] : []));
  if (!all.length) return undefined;
  return {
    plan: all.some((a) => a.plan === "unavailable") ? "unavailable" : all[0].plan,
    packs: all.some((a) => a.packs === "unavailable") ? "unavailable" : all.some((a) => a.packs === "incomplete") ? "incomplete" : "ok",
  };
}

/** One row a line, except that a day's same work started by Peakhour or by shoppers, for one business, is one row. Order is the record's (newest first). */
export function recordRows(lines: RecordLine[], timeZone: string): RecordRow[] {
  const rows: RecordRow[] = [];
  const groups = new Map<string, RecordRow>();
  for (const l of lines) {
    if (!byItself(l)) {
      rows.push({ key: `${l.kind}:${l.id}`, lines: [l] });
      continue;
    }
    const key = `day:${lineDay(l.at, timeZone)}:${l.task}:${l.businessName ?? l.scope}:${l.startedBy?.kind}`;
    const held = groups.get(key);
    if (held) held.lines.push(l);
    else {
      const row = { key, lines: [l] };
      groups.set(key, row);
      rows.push(row);
    }
  }
  return rows;
}

export function statusOf(l: RecordLine): { label: string; tone: "ok" | "info" | "med" } {
  if (l.kind === "free") return { label: "Free", tone: "info" };
  if (l.kind === "not_charged") return { label: "Not charged", tone: "info" };
  if (l.status === "stopped") return { label: "Stopped, charged", tone: "med" };
  if (l.kind === "refund") return { label: "Given back", tone: "ok" };
  if (l.status === "taken_back") return { label: "Taken back", tone: "med" };
  if (l.kind === "bonus" || l.kind === "added") return { label: "Added", tone: "ok" };
  if (l.status === "refunded") return { label: "Charged, given back", tone: "med" };
  return { label: "Charged", tone: "ok" };
}

// ── Monthly summary ──

/** "▲ 6 more", "▼ 80 fewer", "same"; "" when the month before could not be compared. */
export function timesChange(now: number, before: number | null): string {
  if (before === null) return "";
  const d = now - before;
  return d === 0 ? "same" : d > 0 ? `▲ ${fmtNum(d)} more` : `▼ ${fmtNum(-d)} fewer`;
}

/** The change in Peaks used against the month before, as a percentage; null when there is nothing to compare with. */
export function usedChange(used: number, before: number | null | undefined): number | null {
  if (!before || before <= 0) return null;
  return Math.round(((used - before) / before) * 100);
}

export function businessPhrase(businesses: Array<{ id: string; name: string }> | null, chosen: string): string {
  if (chosen) return `, for ${businesses?.find((b) => b.id === chosen)?.name ?? "one business"}`;
  if (!businesses || businesses.length < 2) return "";
  return businesses.length === 2 ? ", for both businesses" : ", for all your businesses";
}

/** The summary as a file. A part that could not be read says so: it is never written as 0. */
export function summaryCsv(s: MonthlySummary): string {
  const unread = "Could not be read";
  const rows: Array<Array<string | number>> = [["Monthly Peaks summary", monthName(s.month)]];
  if (s.running) rows.push(["Note", "So far: this month is still running"]);
  if (s.partialBefore) rows.push(["Note", "This record is partial: the figures are at least these"]);
  const t = s.totals;
  if (t?.estimated) rows.push(["Note", "Includes estimates: some amounts were not recorded exactly"]);
  rows.push([], ["Charged for work", t ? t.charged : unread], ["Given back", t ? t.givenBack : unread], ["Peaks used", t ? Math.max(0, t.used) : unread], ["Pieces of work", t ? t.pieces : unread], ["Free jobs", s.freeJobs ?? unread]);
  rows.push([], ["Job", "Area", "Times", "Peaks"]);
  if (s.jobs) for (const j of s.jobs) rows.push([j.name, areaLabel(j.area), j.times, j.peaks]);
  else rows.push([unread]);
  rows.push([], ["Business", "Peaks"]);
  if (s.byBusiness) for (const b of s.byBusiness) rows.push([b.name ?? (b.scope === "account" ? "Whole account" : "Not recorded"), b.peaks]);
  else rows.push([unread]);
  rows.push([], ["Started by", "Peaks"]);
  if (s.byStarter) for (const b of s.byStarter) rows.push([starterWords(b), b.peaks]);
  else rows.push([unread]);
  return `\uFEFF${rows.map((r) => r.map((v) => csvCell(v)).join(",")).join("\r\n")}\r\n`;
}
