/**
 * The pure rules behind the redesigned Presence pages (Console redesign, lane L8). No React, so they are unit tested.
 *
 * ★A MISSING FIGURE IS NEVER A ZERO. `windowTotals` answers `null` for a metric with no row in the window, and a prior of `null` gives no delta.
 */

import { chartPoints, metricTotal, windowSeries, type InsightDay, type InsightKey } from "@/lib/presence-panels";
import { fieldTitle, valueLines, type ChangeCardData, type RequestGroupId, type RequestStage, type RequestStatus } from "@/lib/presence-edit";
import { requestNeedsYou } from "@/lib/presence-summary";
import { needsAnswer, type ReviewItemLike } from "@/lib/review-reply";
import type { StatusTone } from "@/components/console/status-pill";

const DAY_MS = 86_400_000;

export interface MetricTotals {
  current: number | null;
  prior: number | null;
}

/**
 * Each metric's total over the last `days` days and over the `days` before them, from one daily series. The prior is `null` unless the series
 * holds at least one day of it, so a window the api has not sent history for gives no delta rather than an invented one.
 */
export function windowTotals(series: InsightDay[], days: number, now: Date, keys: readonly InsightKey[]): Record<InsightKey, MetricTotals> {
  const cur = windowSeries(series, days, now);
  const priorNow = new Date(now.getTime() - days * DAY_MS);
  const prior = windowSeries(series, days, priorNow);
  const out = {} as Record<InsightKey, MetricTotals>;
  for (const k of keys) out[k] = { current: metricTotal(cur, k), prior: metricTotal(prior, k) };
  return out;
}

/** How many days of history to ask the api for so a window and the one before it are both there (the api allows 90). */
export function insightsDaysToAsk(days: number, compare: boolean): number {
  return Math.min(90, compare ? days * 2 : days);
}

/** The day-by-day points of one metric for the chart: the window, with the prior window aligned by position. A day with no row is skipped. */
export function chartRows(series: InsightDay[], key: InsightKey, days: number, now: Date, compare: boolean): Array<{ date: string; value: number; prior?: number }> {
  const cur = chartPoints(windowSeries(series, days, now), key, days, now);
  const priorNow = new Date(now.getTime() - days * DAY_MS);
  const prior = chartPoints(windowSeries(series, days, priorNow), key, days, priorNow);
  const rows: Array<{ date: string; value: number; prior?: number }> = [];
  cur.forEach((p, i) => {
    if (p.value === null) return;
    const pv = compare ? prior[i]?.value : null;
    rows.push(pv != null ? { date: p.date, value: p.value, prior: pv } : { date: p.date, value: p.value });
  });
  return rows;
}

// ── Requests ─────────────────────────────────────────────────────────────────

export type RequestChip = "waiting" | "sent" | "applied" | "notnow";

export const REQUEST_CHIP_LABEL: Record<RequestChip, string> = {
  waiting: "Waiting on you",
  sent: "Sent",
  applied: "Applied",
  notnow: "Not now",
};

const SENT_STAGES: ReadonlySet<RequestStage> = new Set(["approved_held", "approved_waiting", "sent", "under_review", "cannot_confirm", "draft"]);

/** The one chip a request belongs to. What needs the merchant is "Waiting on you", what is on its way is "Sent", live is "Applied", the rest is "Not now". */
export function requestChip(r: Pick<RequestStatus, "stage" | "next">): RequestChip {
  if (requestNeedsYou(r) !== null) return "waiting";
  if (r.stage === "live") return "applied";
  if (SENT_STAGES.has(r.stage)) return "sent";
  return "notnow";
}

export const REQUEST_CHIP_TONE: Record<RequestChip, StatusTone> = { waiting: "high", sent: "info", applied: "ok", notnow: "med" };

/** The rows of the before and after table of one change: lines paired by position, so an hours change reads day by day. */
export function diffRows(field: string, before: unknown, after: unknown): Array<{ part: string; now: string; next: string }> {
  const b = valueLines(field, before);
  const a = valueLines(field, after);
  const n = Math.max(b.length, a.length, 1);
  const title = fieldTitle(field);
  return Array.from({ length: n }, (_, i) => ({ part: n === 1 ? title : (title && i === 0 ? title : ""), now: b[i] ?? "Nothing set", next: a[i] ?? "Removed" }));
}

/** How many requests are waiting for the signed-in person (the count Needs you and the Requests chip share). */
export function waitingCount(changes: readonly ChangeCardData[], stageOf: (c: ChangeCardData) => Pick<RequestStatus, "stage" | "next">): number {
  return changes.filter((c) => requestChip(stageOf(c)) === "waiting").length;
}

// ── Google reviews ───────────────────────────────────────────────────────────

export type ReviewChip = "waiting" | "replied" | "low" | "all";

/** Whether a reply is live (or waiting on the network's check): the review is answered. */
export function isAnswered(item: Pick<ReviewItemLike, "review">): boolean {
  return Boolean((item.review?.replyPublished ?? "").trim());
}

/** Waiting on you: the one predicate the Inbox badge and the queue order already use (`needsAnswer`). */
export function isWaiting(item: ReviewItemLike): boolean {
  return needsAnswer(item);
}

export function reviewMatches(chip: ReviewChip, item: ReviewItemLike): boolean {
  switch (chip) {
    case "waiting":
      return isWaiting(item);
    case "replied":
      return isAnswered(item);
    case "low": {
      const r = item.review?.rating;
      return typeof r === "number" && r <= 3;
    }
    default:
      return true;
  }
}

export function reviewCounts(items: readonly ReviewItemLike[]): Record<ReviewChip, number> {
  return { waiting: items.filter((i) => reviewMatches("waiting", i)).length, replied: items.filter((i) => reviewMatches("replied", i)).length, low: items.filter((i) => reviewMatches("low", i)).length, all: items.length };
}

/** Stars to counts over the reviews given (never a made-up share). A review with no rating is left out. */
export function ratingBuckets(items: readonly Pick<ReviewItemLike, "review">[]): Array<{ stars: 1 | 2 | 3 | 4 | 5; count: number }> {
  return ([5, 4, 3, 2, 1] as const).map((stars) => ({ stars, count: items.filter((i) => i.review?.rating === stars).length }));
}

/** The words for a star rating, so the colour is never the only signal. */
export function starsLabel(rating: number | undefined): string {
  return typeof rating === "number" ? `${rating} of 5` : "no rating";
}

// ── Requests: the five groups the api counts ─────────────────────────────────

export const REQUEST_GROUP_ORDER: readonly RequestGroupId[] = ["needs_you", "with_network", "live", "not_sent", "network_changed"];

/** The group chip labels. `label` is the network's name ("Google"), said only where the screen is about one listing. */
export function requestGroupLabel(g: RequestGroupId, label: string): string {
  switch (g) {
    case "needs_you": return "Needs you";
    case "with_network": return `With ${label}`;
    case "live": return "Live";
    case "not_sent": return "Not sent";
    case "network_changed": return `${label} changed something`;
    case "replaced": return "Replaced by a newer change";
  }
}

export const REQUEST_GROUP_TONE: Record<RequestGroupId, StatusTone> = { needs_you: "high", with_network: "info", live: "ok", not_sent: "med", network_changed: "med", replaced: "lock" };

/** The group of one change: the api's own word when it sent one, else the old chip mapped across. */
export function requestGroupOf(c: Pick<ChangeCardData, "group">, st: Pick<RequestStatus, "stage" | "next">): RequestGroupId {
  if (c.group && c.group !== "network_changed") return c.group;  // including "replaced": under All only, no chip
  const chip = requestChip(st);
  return chip === "waiting" ? "needs_you" : chip === "sent" ? "with_network" : chip === "applied" ? "live" : "not_sent";
}

/** "With Google · checking" for a sent change the network has not yet confirmed; the group label alone otherwise. */
export function requestRowStatus(group: RequestGroupId, c: Pick<ChangeCardData, "status">, label: string): string {
  if (group === "with_network") return c.status === "submitted" ? `With ${label} · checking` : `With ${label}`;
  return requestGroupLabel(group, label);
}

/** Who prepared it and who approved it, in one sentence for the row. */
export function requestWho(c: Pick<ChangeCardData, "preparedBy" | "approvedBy">): string {
  const prepared = c.preparedBy === "peakhour" ? "Prepared by Peakhour" : c.preparedBy === "assistant" ? "Prepared by Ask Peakhour" : c.preparedBy === "person" ? "Prepared by your team" : null;
  const approved = c.approvedBy ? (c.approvedBy.kind === "system" ? "sent by itself, as you chose" : "approved by a person") : null;
  return [prepared, approved].filter(Boolean).join(" · ");
}
