/**
 * The Peaks page overview (Console redesign, row 49): pace, use by pillar and by week, read from what the api already gives.
 * Peaks are never shown next to a currency here; only the packs card does that.
 */
import type { ChargeLine } from "@/lib/charge-record";
import type { CreditsHistoryDay, MeteredBalance, RateCardUseCase } from "@/hooks/use-credits";
import { fmtNum } from "@/lib/number-format";

const DAY = 86_400_000;

export interface PaceResult {
  /** The headline: "On pace to use 3,200 of 5,000 by 1 Jan". */
  line: string;
  tone: "good" | "bad" | "flat";
}

/** Use so far in the window, projected to its end, against what may be spent. null when the window has not run long enough to say. */
export function paceOf(b: Pick<MeteredBalance, "used" | "windowStartAt" | "resetAt" | "remaining">, now: number, fmtDate: (iso: string) => string): PaceResult | null {
  if (!b.windowStartAt || !b.resetAt) return null;
  const start = new Date(b.windowStartAt).getTime();
  const end = new Date(b.resetAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const elapsed = Math.max(0, Math.min(now, end) - start) / DAY;
  if (elapsed < 2) return null; // two days of use say little about the month
  const length = (end - start) / DAY;
  const projected = Math.round((b.used / elapsed) * length);
  const allowance = b.used + b.remaining;
  const reset = fmtDate(b.resetAt);
  if (allowance > 0 && projected > allowance) {
    const perDay = b.used / elapsed;
    const daysLeft = perDay > 0 ? Math.floor(b.remaining / perDay) : 0;
    return { line: `At this pace Peaks run out in about ${daysLeft} ${daysLeft === 1 ? "day" : "days"}, before they reset on ${reset}`, tone: "bad" };
  }
  return { line: `On pace to use ${fmtNum(projected)} of ${fmtNum(allowance)} by ${reset}`, tone: "good" };
}

export interface PillarUse {
  pillar: string;
  label: string;
  peaks: number;
}

const PILLAR_LABEL: Record<string, string> = {
  content: "Content",
  growth: "Growth",
  commerce: "Commerce",
  presence: "Presence",
  support: "Inbox",
  inbox: "Inbox",
  studio: "Studio",
  leads: "Leads",
};

/**
 * Peaks charged per pillar, from the charge record: each line's task is matched to the rate card's label to learn its pillar.
 * Lines whose task has no pillar on the rate card are counted under "Other". Refund lines subtract; bonus lines are not use and are left out. The record is paged, so this covers the charges loaded.
 */
export function peaksByPillar(lines: readonly ChargeLine[], rows: readonly Pick<RateCardUseCase, "label" | "pillar">[] | undefined): PillarUse[] {
  const pillarOf = new Map<string, string>();
  for (const r of rows ?? []) if (r.pillar) pillarOf.set(r.label.toLowerCase(), r.pillar);
  const totals = new Map<string, number>();
  for (const l of lines) {
    if (l.kind !== "charge" && l.kind !== "refund") continue;
    const key = pillarOf.get(l.task.toLowerCase()) ?? "other";
    totals.set(key, (totals.get(key) ?? 0) + l.credits);
  }
  return [...totals.entries()]
    .map(([pillar, peaks]) => ({ pillar, label: pillar === "other" ? "Other" : (PILLAR_LABEL[pillar] ?? pillar), peaks: Math.max(0, peaks) }))
    .filter((p) => p.peaks > 0)
    .sort((a, b) => b.peaks - a.peaks);
}

export interface WeekPoint {
  date: string;
  value: number;
}

/** Daily Peaks into 7-day buckets ending on the last day given; each bucket is dated by its first day. */
export function weeklyPeaks(days: readonly CreditsHistoryDay[]): WeekPoint[] {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const out: WeekPoint[] = [];
  for (let end = sorted.length; end > 0; end -= 7) {
    const slice = sorted.slice(Math.max(0, end - 7), end);
    out.unshift({ date: slice[0].date, value: slice.reduce((s, d) => s + d.peaks, 0) });
  }
  return out;
}
