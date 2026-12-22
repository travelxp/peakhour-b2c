import type { HolidayIdeaStat } from "./plan-api";

export { holidayKey } from "@/lib/plan-ideas";

/** What a holiday row knows about its ideas. `unknown` is a failed read: never shown as "No idea yet". */
export type HolidayIdeas = { state: "ideas"; count: number; ideaId: string | null } | { state: "none" } | { state: "unknown" };

export function holidayIdeasOf(stats: readonly HolidayIdeaStat[] | undefined, failed: boolean, key: string): HolidayIdeas {
  if (failed || !stats) return { state: "unknown" };
  const s = stats.find((x) => x.key === key);
  // a count with no idea to open is still a count: the row says so, without a link, and never "none"
  return s && s.ideaCount > 0 ? { state: "ideas", count: s.ideaCount, ideaId: s.firstIdeaId } : { state: "none" };
}

/** Whether a date offers Get ideas: the api's own flag when the read answered, else the page's local rule (status only). Both hide the button on the same rows. */
export function holidayMakesIdeas(stats: readonly HolidayIdeaStat[] | undefined, key: string, fallback: boolean): boolean {
  return stats?.find((x) => x.key === key)?.canGetIdeas ?? fallback;
}

export const ideaCountWord = (n: number): string => `${n} ${n === 1 ? "idea" : "ideas"}`;

/** The same idea page the Ideas list opens. */
export const openIdeaHref = (ideaId: string): string => `/dashboard/strategist/${ideaId}`;

/** "Coming up": "N ideas", "no idea yet", or (a failed read) "idea count unavailable", never "no idea yet" for a read that failed. */
export function comingUpIdeaWord(h: HolidayIdeas, canGetIdeas = true): string | null {
  return h.state === "ideas" ? ideaCountWord(h.count) : h.state === "none" ? (canGetIdeas ? "no idea yet" : null) : "idea count unavailable";
}
