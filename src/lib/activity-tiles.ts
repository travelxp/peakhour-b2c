/** Pure: the four Activity tiles from the work log's summary rows and the Peaks history. */
import type { WorkLogSummaryRowWire } from "@/lib/api/console-home";

/** Only these Growth rows are a price or budget change; other Growth rows (a plan started, a report) are not. */
const CHANGE_IDS = ["summary:growth:stock_pause", "summary:growth:rebalance", "summary:growth:overlap_pause"] as const;

export function tileCounts(rows: readonly Pick<WorkLogSummaryRowWire, "id" | "count" | "pillar">[]): { posts: number; chats: number; changes: number } {
  const n = (id: string): number => rows.filter((r) => r.id === id).reduce((t, r) => t + r.count, 0);
  // Prices and ad budgets: store changes Peakhour made, and what a Growth plan's switches did (paused, moved budget).
  const changes = n("summary:commerce:action") + CHANGE_IDS.reduce((t, id) => t + n(id), 0);
  return { posts: n("summary:content:published"), chats: n("summary:inbox:resolved"), changes };
}

/** Peaks charged in [from, to] (UTC "YYYY-MM-DD", inclusive) from the daily history. The history keeps 30 days. */
export function peaksInWindow(days: readonly { date: string; peaks: number }[], from: string, to: string): number {
  const total = days.filter((d) => d.date >= from && d.date <= to).reduce((t, d) => t + d.peaks, 0);
  // Every Peaks figure a person reads is the nearest 5.
  return Math.round(total / 5) * 5;
}
