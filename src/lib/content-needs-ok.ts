import type { NeedsOkGroup, NeedsOkItem, NeedsOkSource } from "@/hooks/use-needs-ok";

/** The filter chips of Needs your OK. Drafts, reuse sets and news drafts are decided here; the rest are decided in their own place. */
export type NeedsOkFilter = "all" | "drafts" | "reuse" | "news" | "elsewhere";

const FILTER_OF: Record<NeedsOkSource, NeedsOkFilter> = {
  scheduled_posts: "drafts",
  ideas: "drafts",
  plans: "drafts",
  linkedin_drafts: "drafts",
  repurposed: "reuse",
  news: "news",
  web_pages: "elsewhere",
  studio_shortlist: "elsewhere",
  tiktok_choices: "elsewhere",
  tiktok_waiting: "elsewhere",
};

export function filterOf(source: NeedsOkSource): NeedsOkFilter {
  return FILTER_OF[source] ?? "elsewhere";
}

/** Where a row that is decided elsewhere goes: its own words, so the detail says "Decided in Studio, not here". */
const ELSEWHERE: Partial<Record<NeedsOkSource, string>> = {
  web_pages: "Web pages",
  studio_shortlist: "Studio",
  tiktok_choices: "TikTok",
  tiktok_waiting: "TikTok",
};

export function decidedIn(source: NeedsOkSource): string | null {
  return ELSEWHERE[source] ?? null;
}

/** All rows of every readable group, de-duplicated, in the api's order. */
export function allRows(groups: readonly NeedsOkGroup[], more: readonly NeedsOkItem[] = []): NeedsOkItem[] {
  const map = new Map<string, NeedsOkItem>();
  for (const g of groups) for (const i of g.items) map.set(`${i.source}:${i.id}`, i);
  for (const i of more) map.set(`${i.source}:${i.id}`, i);
  return [...map.values()];
}

/** Rows per chip, counting every row that waits (a group's `count`), not only the page that was loaded. */
export function chipCounts(groups: readonly NeedsOkGroup[]): Record<NeedsOkFilter, number> {
  const out: Record<NeedsOkFilter, number> = { all: 0, drafts: 0, reuse: 0, news: 0, elsewhere: 0 };
  for (const g of groups) {
    out[filterOf(g.source)] += g.count;
    if (filterOf(g.source) !== "elsewhere") out.all += g.count;
  }
  return out;
}

/** The list for a chip and a search. "All" lists everything, with the rows decided elsewhere last (they are not in its count). */
export function visibleRows(rows: readonly NeedsOkItem[], filter: NeedsOkFilter, q: string): NeedsOkItem[] {
  const needle = q.trim().toLowerCase();
  const kept = rows.filter((r) => {
    if (filter !== "all" && filterOf(r.source) !== filter) return false;
    return !needle || r.title.toLowerCase().includes(needle) || r.why.toLowerCase().includes(needle);
  });
  const here = kept.filter((r) => filterOf(r.source) !== "elsewhere");
  const there = kept.filter((r) => filterOf(r.source) === "elsewhere");
  return [...here, ...there];
}

/** Two-letter badge for a row, from its kind. */
export function badgeOf(source: NeedsOkSource): string {
  switch (filterOf(source)) {
    case "reuse": return "RS";
    case "news": return "NW";
    case "drafts": return "DR";
    default: return source === "studio_shortlist" ? "ST" : source === "web_pages" ? "WP" : "TT";
  }
}
