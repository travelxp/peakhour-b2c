import type { StatusTone } from "@/components/console/status-pill";

/**
 * Support tickets page (Settings > Support tickets): the words, tones and filters, kept pure so the page and its tests share them.
 * The api returns the person's own tickets for this business, newest first, up to 100 (`GET /v1/feedback`). Filtering is done here,
 * on that one list, so the counts on the chips are real and a switch of filter never refetches.
 */

export type StatusFilter = "all" | "open" | "done";

export const STATUS_FILTERS: ReadonlyArray<{ key: StatusFilter; label: string }> = [
  { key: "all", label: "All" },
  { key: "open", label: "Open" },
  { key: "done", label: "Done" },
];

const STATUS_WORDS: Record<string, { label: string; tone: StatusTone }> = {
  pending: { label: "Pending", tone: "med" },
  acknowledged: { label: "Acknowledged", tone: "gold" },
  in_progress: { label: "In progress", tone: "info" },
  resolved: { label: "Resolved", tone: "ok" },
  closed: { label: "Closed", tone: "med" },
};

const CATEGORY_WORDS: Record<string, { label: string; tone: StatusTone }> = {
  bug: { label: "Bug", tone: "crit" },
  feature: { label: "Idea", tone: "info" },
  improvement: { label: "Improvement", tone: "gold" },
  question: { label: "Question", tone: "med" },
};

export const CATEGORY_KEYS = ["bug", "feature", "improvement", "question"] as const;

/** An unknown status or kind from a newer api still shows its own words, never a blank pill. */
export function statusWords(status: string): { label: string; tone: StatusTone } {
  return STATUS_WORDS[status] ?? { label: status.replace(/_/g, " "), tone: "med" };
}
export function categoryWords(category: string): { label: string; tone: StatusTone } {
  return CATEGORY_WORDS[category] ?? { label: category, tone: "med" };
}

/** Done means the team has finished with it; everything else, including a status we do not know, is still open. */
export function isDone(status: string): boolean {
  return status === "resolved" || status === "closed";
}

/** The address value for a filter: unknown or missing values mean All, so a stale link never hides tickets. */
export function parseStatusFilter(v: string | null | undefined): StatusFilter {
  return v === "open" || v === "done" ? v : "all";
}
export function parseCategory(v: string | null | undefined): string | null {
  return (CATEGORY_KEYS as readonly string[]).includes(v ?? "") ? (v as string) : null;
}

interface Filterable {
  status: string;
  category: string;
}

export function filterTickets<T extends Filterable>(tickets: readonly T[], status: StatusFilter, category: string | null): T[] {
  return tickets.filter((t) => {
    if (status === "open" && isDone(t.status)) return false;
    if (status === "done" && !isDone(t.status)) return false;
    return category === null || t.category === category;
  });
}

/** Chip counts follow the kind filter, so "Open 3" is what choosing Open would show. */
export function statusCounts<T extends Filterable>(tickets: readonly T[], category: string | null): Record<StatusFilter, number> {
  const inKind = category === null ? tickets : tickets.filter((t) => t.category === category);
  const done = inKind.filter((t) => isDone(t.status)).length;
  return { all: inKind.length, open: inKind.length - done, done };
}
