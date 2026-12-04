import { ACTIONABLE_TYPES, itemsForFilter, type Insight } from "@/lib/insights";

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
      return itemsForFilter(items, "needs_action");
    case "rising":
      return items.filter((i) => i.status === "open" && (i.trend === "up" || i.trend === "new"));
    case "answered":
      return items.filter((i) => i.status === "closed");
    case "not_now":
      return items.filter((i) => i.status === "dismissed");
  }
}

export function askChipCount(items: readonly Insight[], chip: AskChip, needsAction?: number): number {
  if (chip === "needs" && typeof needsAction === "number" && Number.isFinite(needsAction)) return needsAction;
  return topicsForChip(items, chip).length;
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
