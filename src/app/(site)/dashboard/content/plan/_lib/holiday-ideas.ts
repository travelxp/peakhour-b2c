import type { HolidayIdeaStat } from "./plan-api";

/** A holiday row's key: its name and month (the list has no id). The api uses the same key to link an idea to its holiday. */
export const holidayKey = (e: { name: string; month: number }): string => `${e.name}|${e.month}`;

/** What a holiday row knows about its ideas. `unknown` is a failed read: never shown as "No idea yet". */
export type HolidayIdeas = { state: "ideas"; count: number; ideaId: string } | { state: "none" } | { state: "unknown" };

export function holidayIdeasOf(stats: readonly HolidayIdeaStat[] | undefined, failed: boolean, key: string): HolidayIdeas {
  if (failed || !stats) return { state: "unknown" };
  const s = stats.find((x) => x.key === key);
  return s && s.ideaCount > 0 && s.firstIdeaId ? { state: "ideas", count: s.ideaCount, ideaId: s.firstIdeaId } : { state: "none" };
}

export const ideaCountWord = (n: number): string => `${n} ${n === 1 ? "idea" : "ideas"}`;

/** The same idea page the Ideas list opens. */
export const openIdeaHref = (ideaId: string): string => `/dashboard/strategist/${ideaId}`;

/** "Coming up": "N ideas", "no idea yet", or (a failed read) "idea count unavailable", never "no idea yet" for a read that failed. */
export function comingUpIdeaWord(h: HolidayIdeas): string {
  return h.state === "ideas" ? ideaCountWord(h.count) : h.state === "none" ? "no idea yet" : "idea count unavailable";
}
