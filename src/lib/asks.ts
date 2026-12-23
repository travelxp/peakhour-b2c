import { ACTIONABLE_TYPES, needsAnswer, needsChipCount, type Insight, type InsightsResponse } from "@/lib/insights";
import { fmtNum } from "@/lib/number-format";

/**
 * What customers ask about (Console redesign, Inbox › asks): the topic queue's chips, built from the api's insights. The api decides what
 * counts as needing an answer; this file only sorts its rows into the four chips the page shows.
 */
export type AskChip = "needs" | "rising" | "answered" | "not_now";

export const ASK_CHIPS: ReadonlyArray<{ key: AskChip; label: string }> = [
  { key: "needs", label: "Needs an answer" },
  { key: "rising", label: "Rising" },
  { key: "answered", label: "Answered" },
  { key: "not_now", label: "Not now" },
];

export const DEFAULT_ASK_CHIP: AskChip = "needs";

export function askChipFromParam(v: string | null | undefined): AskChip {
  return ASK_CHIPS.some((c) => c.key === v) ? (v as AskChip) : DEFAULT_ASK_CHIP;
}

/** Open topics the merchant can fill a gap for ("Needs an answer"), open topics asked more than before ("Rising"), closed ones ("Answered"), set-aside ones ("Not now"). */
export function topicsForChip(items: readonly Insight[], chip: AskChip): Insight[] {
  switch (chip) {
    case "needs":
      // the api's actionable types, and a store-information topic that still has an open Knowledge request (it is answered there)
      return items.filter(needsAnswer);
    case "rising":
      return items.filter((i) => i.status === "open" && (i.trend === "up" || i.trend === "new"));
    case "answered":
      return items.filter((i) => i.status === "closed");
    case "not_now":
      return items.filter((i) => i.status === "dismissed");
  }
}

/** Each chip's number is what the page lists under it. The Needs chip also counts the Knowledge row once when it is shown, so it equals the api's `needsAction`. */
export function askChipCount(data: Pick<InsightsResponse, "items" | "knowledgeGaps">, chip: AskChip): number {
  return chip === "needs" ? needsChipCount(data) : topicsForChip(data.items, chip).length;
}

/** Case-insensitive match on the topic's title and summary; an empty search matches everything. */
export function topicMatches(item: Pick<Insight, "title" | "summary">, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  return item.title.toLowerCase().includes(q) || (item.summary ?? "").toLowerCase().includes(q);
}

/** The pill beside a topic: how it moved on the window before, in words as well as an arrow. */
export function trendPill(trend: Insight["trend"]): { tone: "high" | "info" | "med" | "ok"; text: string } {
  switch (trend) {
    case "up":
      return { tone: "high", text: "▲ Rising" };
    case "new":
      return { tone: "info", text: "New" };
    case "down":
      return { tone: "ok", text: "▼ Falling" };
    default:
      return { tone: "med", text: "Steady" };
  }
}

export { ACTIONABLE_TYPES };

/** "WhatsApp 24 · Website chat 6": where the asks came from, most first. A surface the page has no name for is left out. */
export function whereLine(where: Record<string, number> | undefined, names: Record<string, string>): string {
  return Object.entries(where ?? {})
    .filter(([s, n]) => names[s] && Number.isFinite(n) && n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([s, n]) => `${names[s]} ${fmtNum(n)}`)
    .join(" · ");
}

/** "The assistant answered only 12 of 41", "all 23", or null when the api measured nothing (or sent a number that is not one) for the topic. `count` is clamped to 0..of. */
export function answeredHeadline(a: Insight["answered"]): { text: string; full: boolean; count: number; of: number } | null {
  if (!a || !Number.isFinite(a.of) || a.of <= 0 || !Number.isFinite(a.count)) return null;
  const count = Math.min(Math.max(0, a.count), a.of);
  if (count >= a.of) return { text: `The assistant answered all ${fmtNum(a.of)}`, full: true, count, of: a.of };
  if (count === 0) return { text: `The assistant answered none of ${fmtNum(a.of)}`, full: false, count, of: a.of };
  return { text: `The assistant answered only ${fmtNum(count)} of ${fmtNum(a.of)}`, full: false, count, of: a.of };
}

/** The "Answered last month" strip: topics that were open and are now closed, newest asked first. */
export function answeredStrip(items: readonly Insight[]): Insight[] {
  return items.filter((i) => i.status === "closed").sort((a, b) => b.lastAskedAt.localeCompare(a.lastAskedAt)).slice(0, 5);
}
