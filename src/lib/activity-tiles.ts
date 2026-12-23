/** Pure: the four Activity tiles from the work log's summary rows and the Peaks history. */
import type { WorkLogSummaryRowWire } from "@/lib/api/console-home";

/** Only these Growth rows are a price or budget change; other Growth rows (a plan started, a report) are not. */
const CHANGE_IDS = ["summary:growth:stock_pause", "summary:growth:rebalance", "summary:growth:cost_cut", "summary:growth:overlap_pause"] as const;

export function tileCounts(rows: readonly Pick<WorkLogSummaryRowWire, "id" | "count" | "pillar">[]): { posts: number; chats: number; changes: number } {
  const n = (id: string): number => rows.filter((r) => r.id === id).reduce((t, r) => t + r.count, 0);
  // Prices and ad budgets: store changes Peakhour made, and what a Growth plan's switches did (paused, moved budget).
  const changes = n("summary:commerce:action") + CHANGE_IDS.reduce((t, id) => t + n(id), 0);
  return { posts: n("summary:content:published"), chats: n("summary:inbox:resolved"), changes };
}
