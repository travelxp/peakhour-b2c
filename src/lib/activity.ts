/**
 * Activity (Console redesign): pure helpers for the page that shows what is running, what happened and what it cost.
 * No React here, so every sentence and rule is unit tested.
 */
import type { Job } from "@/hooks/use-jobs";
import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";
import type { ActivityByWire, ActivityEntryWire, ActivityStatusWire, WirePillar } from "@/lib/api/console-home";
import { fmtNum } from "@/lib/number-format";

import { formatInBusinessZone } from "@/lib/zoned-format";
export type ActivityPillar = "all" | Extract<WirePillar, "content" | "inbox" | "growth" | "commerce" | "presence" | "studio">;
export type StatusFilter = "any" | ActivityStatusWire | "running";
export type ByFilter = "anyone" | ActivityByWire;

/** The pillar chips of Activity: "All" plus the pillars that have work in this log. */
export const ACTIVITY_PILLARS: ReadonlyArray<{ key: ActivityPillar; label: string }> = [
  { key: "all", label: "All" },
  { key: "content", label: "Content" },
  { key: "inbox", label: "Inbox" },
  { key: "growth", label: "Growth" },
  { key: "commerce", label: "Commerce" },
  { key: "presence", label: "Presence" },
  { key: "studio", label: "Studio" },
];

export const STATUS_CHIPS: ReadonlyArray<{ key: StatusFilter; label: string }> = [
  { key: "any", label: "Any" },
  { key: "done", label: "Completed" },
  { key: "running", label: "Running" },
  { key: "failed", label: "Failed" },
  { key: "cancelled", label: "Cancelled" },
];

export const BY_CHIPS: ReadonlyArray<{ key: ByFilter; label: string }> = [
  { key: "anyone", label: "Anyone" },
  { key: "peakhour", label: "Peakhour" },
  { key: "person", label: "Your team" },
];

/** Read the `?pillar=` chip; anything unknown is All. */
export function parsePillarParam(value: string | null | undefined): ActivityPillar {
  return ACTIVITY_PILLARS.some((p) => p.key === value) ? (value as ActivityPillar) : "all";
}
export function parseStatusParam(value: string | null | undefined): StatusFilter {
  return STATUS_CHIPS.some((s) => s.key === value) ? (value as StatusFilter) : "any";
}
export function parseByParam(value: string | null | undefined): ByFilter {
  return BY_CHIPS.some((b) => b.key === value) ? (value as ByFilter) : "anyone";
}

const PILLAR_WORD: Record<string, string> = { content: "Content", inbox: "Inbox", growth: "Growth", commerce: "Commerce", presence: "Presence", studio: "Studio", leads: "Leads", website: "Website", account: "Account" };
export const pillarWord = (p: string | undefined): string => (p ? (PILLAR_WORD[p] ?? p) : "");

/** The job sentence the rows read: its own name, else the kind made readable. */
const FRIENDLY_TITLE: Record<string, string> = {
  content_analyse: "Re-analysing content library",
  tag_drafts: "Tagging batch",
  voice_card_refresh: "Refreshing brand voice",
  beehiiv_sync_full: "Syncing Beehiiv",
};

export function jobTitle(job: Pick<Job, "displayName" | "kind">): string {
  if (job.displayName) return job.displayName;
  if (FRIENDLY_TITLE[job.kind]) return FRIENDLY_TITLE[job.kind]!;
  return job.kind.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function isRunning(job: Pick<Job, "status">): boolean {
  return job.status === "running" || job.status === "pending";
}

// ── who, and what it cost ─────────────────────────────────────────────────────────────────────────────────────────

/** "Peakhour", the person's name, or "Your team" when the name could not be read. A row whose author the api could not read says nothing (never a guess). */
export function whoWord(by: ActivityByWire | undefined, byName: string | undefined): string | undefined {
  if (by === "person") return byName ?? "Your team";
  return by === "peakhour" ? (byName ?? "Peakhour") : undefined;
}

/** A Peaks figure as a person reads it: the nearest 5, whole, grouped. The ONE helper every Peaks figure on this page goes through (rows, running rows, the Stop box). */
export function peaksWord(n: number): string {
  return `${fmtNum((Math.round(n / 5) * 5))} Peaks`;
}

/**
 * What it cost, in words, for one finished item. `undefined` = not known: nothing is said (never "free" by guess).
 * Failed: never charged. Cancelled: the job's price is charged in full, as the Stop box said.
 */
export function costWord(e: Pick<ActivityEntryWire, "outcome" | "peaks">): string | undefined {
  // A failed run is not charged. If the api says it was (a figure above 0), say so: never "not charged" over a charge.
  if (e.outcome === "failed") return e.peaks !== undefined && e.peaks > 0 ? `${peaksWord(e.peaks)} charged` : "not charged";
  if (e.peaks === undefined) return undefined;
  if (e.peaks === 0) return e.outcome === "cancelled" ? "not charged" : "free";
  return e.outcome === "cancelled" ? `${peaksWord(e.peaks)}, charged in full as shown when stopping` : peaksWord(e.peaks);
}

const timeOf = (iso: string): string => formatInBusinessZone(iso, "en-GB", { hour: "2-digit", minute: "2-digit" });

/** The grey line under a row: "Content · Peakhour · 09:30 · free". */
export function metaLine(e: ActivityEntryWire): string {
  const parts: Array<string | undefined> = [pillarWord(e.pillar), e.outcome === "cancelled" && e.stoppedByName ? `stopped by ${e.stoppedByName}` : whoWord(e.by, e.byName), timeOf(e.at)];
  const cost = costWord(e);
  // A post going out is free: the writing was charged when it was drafted (never read as the post being free to make).
  if (cost) parts.push(e.kind === "published" && cost === "free" && e.writingCharged ? "free (the writing was charged when drafted)" : cost);
  if (e.meta) parts.push(e.meta);
  return parts.filter((p): p is string => !!p).join(" · ");
}

/** A grouped row that has items behind it ("Answered 14 customers"): how many, else nothing. Only a day of answered conversations opens into a list. */
export function groupItemCount(e: Pick<ActivityEntryWire, "id" | "count">): number | undefined {
  return e.id.startsWith("resolved_day:") && (e.count ?? 0) > 1 ? e.count : undefined;
}

/** How long ago the running list was read: "just now" under 15 seconds, then seconds, then minutes. */
export function freshnessWord(ageMs: number): string {
  const s = Math.max(0, Math.round(ageMs / 1000));
  if (s < 15) return "just now";
  if (s < 60) return `${s} seconds ago`;
  const m = Math.floor(s / 60);
  return m === 1 ? "1 minute ago" : `${m} minutes ago`;
}

export const STATUS_WORD: Record<ActivityStatusWire, string> = { done: "Completed", failed: "Failed", cancelled: "Cancelled" };

// ── days ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** "Today · Tue 1 Dec", "Yesterday · Mon 30 Nov", then "Sun 29 Nov". Local days; `now` is injectable for tests. */
export function dayLabel(iso: string, now: Date = new Date()): string {
  // ★THE BUSINESS'S DAYS (never the browser's): with no zone known there is no day to name, and the group has no label (the screen says the zone is unset)
  const d = new Date(iso);
  const key = (x: Date) => formatInBusinessZone(x, "en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });
  if (!key(d)) return "";
  const diff = Math.round((Date.parse(`${key(now)}T00:00:00Z`) - Date.parse(`${key(d)}T00:00:00Z`)) / 86_400_000);
  const text = formatInBusinessZone(d, "en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  return diff === 0 ? `Today · ${text}` : diff === 1 ? `Yesterday · ${text}` : text;
}

/** Entries (newest first) grouped under their day label, in order. */
export function groupByDay<T extends { at: string }>(entries: readonly T[], now: Date = new Date()): Array<{ label: string; items: T[] }> {
  const out: Array<{ label: string; items: T[] }> = [];
  for (const e of entries) {
    const label = dayLabel(e.at, now);
    const last = out[out.length - 1];
    if (last && last.label === label) last.items.push(e);
    else out.push({ label, items: [e] });
  }
  return out;
}

/** Search over what is loaded: every word must appear in the title, the meta, the pillar, who did it, who stopped it or the status word ("failed", "completed"). */
export function matchesSearch(e: Pick<ActivityEntryWire, "title" | "meta" | "byName" | "pillar"> & Partial<Pick<ActivityEntryWire, "by" | "stoppedByName" | "outcome">>, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = `${e.title} ${e.meta ?? ""} ${e.byName ?? ""} ${pillarWord(e.pillar)} ${whoWord(e.by, e.byName) ?? ""} ${e.stoppedByName ?? ""} ${e.outcome ? STATUS_WORD[e.outcome] : ""}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

// ── running now ───────────────────────────────────────────────────────────────────────────────────────────────────

export type OrgRole = string | undefined;

/** The running jobs the filters keep. Failed, completed and cancelled hide the card (nothing running matches them). */
export function filterRunning(jobs: readonly Job[], f: { pillar: ActivityPillar; status: StatusFilter; by: ByFilter }): Job[] {
  if (f.status === "done" || f.status === "failed" || f.status === "cancelled") return [];
  // ONE doer rule with the api: a job with no starter is Peakhour's (never "unknown")
  return jobs.filter((j) => !j.routine && (f.pillar === "all" || j.pillar === f.pillar) && (f.by === "anyone" || (j.by === "person" ? "person" : "peakhour") === f.by));
}

/** Viewers see everything and press nothing. Editors stop their team's work; Peakhour's own jobs are stopped by owners and admins. */
export function canStop(role: OrgRole, job: Pick<Job, "by">): boolean {
  if (role === "owner" || role === "admin") return true;
  return role === "editor" && job.by === "person";
}

/** Editors and above run a failed job again. */
export function canRetry(role: OrgRole): boolean {
  return role === "owner" || role === "admin" || role === "editor";
}

/**
 * The Stop box (owner, 18 Dec): a running job is charged its full price whether it is stopped or finishes, and what is done is kept. A job still queued never started: stopping it charges nothing.
 * `peaks` is the hold price and the api sends it only for queued and running jobs.
 */
export function stopCopy(job: Pick<Job, "peaks" | "status" | "stopCharges" | "stopFinishes">): { what: string; cost: string } {
  const what = "What is already done is kept. The rest stops at the next safe point.";
  // `stopCharges` is the api's own answer to "what does Stop charge now". Without it: a queued job charges nothing, a running one its price.
  const charged = job.stopCharges ?? (job.status === "pending" ? 0 : job.peaks ?? 0);
  // One atom of work: Stop cannot interrupt it, so it finishes and is charged in full.
  if (job.stopFinishes && charged > 0) return { what: "This one cannot be stopped part-way, so it finishes.", cost: `It finishes and is charged: the ${peaksWord(charged)} for this job.` };
  // Running, nothing finished yet: it stops at the next safe point and nothing is charged.
  if (charged <= 0 && job.status === "running" && job.stopCharges === 0) return { what, cost: "Nothing has finished yet, so stopping it now costs nothing: no Peaks are charged." };
  if (charged <= 0 && (job.status === "pending" || job.stopCharges === 0)) return { what: "It has not started, so nothing is lost. It is taken off the queue.", cost: "Stopping it now costs nothing: it has not started, so no Peaks are charged." };
  return { what, cost: charged > 0 ? `Stopping costs nothing extra, but the ${peaksWord(charged)} for this job are charged whether you stop it or it finishes.` : "Stopping costs nothing extra." };
}

/** Progress of a running job: its own units, else how many of its parts are done. */
export function jobProgress(job: Pick<Job, "progress" | "childrenDone" | "childrenTotal">): { done: number; total: number } {
  const total = job.progress?.totalUnits ?? 0;
  if (total > 0) return { done: job.progress?.processedUnits ?? 0, total };
  const parts = job.childrenTotal ?? 0;
  return parts > 0 ? { done: job.childrenDone ?? 0, total: parts } : { done: 0, total: 0 };
}

/** The line under a running row: "Studio · Meera Nair · started 10:40 · 1 of 4 done · 240 Peaks". */
export function runningMeta(job: Job): string {
  const { done, total } = jobProgress(job);
  const parts = [pillarWord(job.pillar), whoWord(job.by, job.byName), `started ${timeOf(job.createdAt)}`];
  if (job.cancelRequested) parts.push("stopping");
  else if (total > 0) parts.push(`${done} of ${total} done`);
  else if (job.progress?.currentLabel) parts.push(job.progress.currentLabel);
  if (job.peaks) parts.push(peaksWord(job.peaks));
  return parts.filter(Boolean).join(" · ");
}

/**
 * ★THE PRINTED START DAY IS SENT ONLY WHEN THE BUSINESS ZONE IS KNOWN (FIGS review): before the zone has loaded, when its read failed, or when the business has none, the window's `from` is a UTC date
 * and the api would count back 29 or 31 days from it. In those cases the page sends the day count alone. A custom range never sends one (it falls back to a preset).
 */
export function windowFrom(w: { window: string; from: string }, zoneReady: boolean): string | undefined {
  return zoneReady && w.window !== "custom" ? w.from : undefined;
}

/** The window Activity reads: a preset, 1 to 90 days. A custom range in the URL (the picker offers none here) falls back to the default 30 days, never an unbounded read. */
export function activityDays(w: { window: string; days: number }): number {
  if (w.window === "custom") return COMMERCE_WINDOW_DAYS;
  return Math.min(Math.max(Math.floor(w.days) || COMMERCE_WINDOW_DAYS, 1), 90);
}
