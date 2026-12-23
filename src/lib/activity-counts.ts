/** Pure: the numbers on the Activity filter chips. Faceted: a chip's number is what pressing it would list GIVEN the other two groups' chips, so the chips never promise a list that is empty. */
import { ACTIVITY_PILLARS, type ActivityPillar, type ByFilter, type StatusFilter } from "@/lib/activity";
import { fmtNum } from "@/lib/number-format";

export interface CountCell {
  pillar: string;
  status: "done" | "failed" | "cancelled" | "running";
  by: "peakhour" | "person";
  n: number;
}

export interface Selection {
  pillar: ActivityPillar;
  status: StatusFilter;
  by: ByFilter;
}

export interface ChipCounts {
  pillar: Record<string, number>;
  status: Record<string, number>;
  by: Record<string, number>;
}

const STATUSES = ["done", "failed", "cancelled", "running"] as const;

/** `finished`: the api's cells (finished work). `running`: what runs now, one cell per running job, counted by the page itself. */
export function chipCounts(finished: readonly CountCell[], running: ReadonlyArray<{ pillar?: string; by?: "peakhour" | "person" }>, sel: Selection, seedPillars: readonly string[] = []): ChipCounts {
  const cells: CountCell[] = [
    ...finished,
    ...running.map((j): CountCell => ({ pillar: j.pillar ?? "", status: "running", by: j.by === "person" ? "person" : "peakhour", n: 1 })),
  ];
  const ok = {
    pillar: (c: CountCell) => sel.pillar === "all" || c.pillar === sel.pillar,
    status: (c: CountCell) => sel.status === "any" || c.status === sel.status,
    by: (c: CountCell) => sel.by === "anyone" || c.by === sel.by,
  };
  const sum = (keep: (c: CountCell) => boolean): number => cells.filter(keep).reduce((t, c) => t + c.n, 0);
  const out: ChipCounts = { pillar: {}, status: {}, by: {} };
  const pillars = new Set([...seedPillars, ...cells.map((c) => c.pillar)]);
  out.pillar.all = sum((c) => ok.status(c) && ok.by(c));
  for (const p of pillars) out.pillar[p] = sum((c) => c.pillar === p && ok.status(c) && ok.by(c));
  out.status.any = sum((c) => ok.pillar(c) && ok.by(c));
  for (const s of STATUSES) out.status[s] = sum((c) => c.status === s && ok.pillar(c) && ok.by(c));
  out.by.anyone = sum((c) => ok.pillar(c) && ok.status(c));
  out.by.peakhour = sum((c) => c.by === "peakhour" && ok.pillar(c) && ok.status(c));
  out.by.person = sum((c) => c.by === "person" && ok.pillar(c) && ok.status(c));
  return out;
}

/**
 * Whether a chip's number includes the api's (finished-work) cells, and so can be "at least": the Running filter leaves only what runs now, which the page counts itself and exactly. The Status chip "Running" is
 * always exact; every other number reads the api whenever the status filter is not Running.
 */
export function includesApi(group: "pillar" | "status" | "by", key: string, sel: Selection): boolean {
  if (group === "status") return key !== "running";
  return sel.status !== "running";
}

/** The running jobs, each id once, and none that already finished in the list this page holds (a job the poll still lists after it ended would be counted as running AND finished). */
export function uniqueRunning<T extends { _id: string }>(running: readonly T[], finishedJobIds: ReadonlySet<string>): T[] {
  const seen = new Set<string>();
  return running.filter((j) => (seen.has(j._id) || finishedJobIds.has(j._id) ? false : (seen.add(j._id), true)));
}

/** "186", or "186+" when the api could not count everything ("at least"). Never shown for a chip with nothing to count behind it unknown. */
export const countWord = (n: number | undefined, partial: boolean): string | undefined => (n === undefined ? undefined : `${fmtNum(n)}${partial && n > 0 ? "+" : ""}`);

export interface ChipWords {
  pillar: Record<string, string>;
  status: Record<string, string>;
  by: Record<string, string>;
}

/**
 * The words on the chips: each chip's number, with "+" only where the number includes the api's counts AND the api said they are partial.
 *  - Typing in the search box hides every number: the numbers count the list WITHOUT the search, so they would promise rows the search takes away.
 *  - A running job counts once: by its id, and not at all when the counts answer already holds it as finished (its `recentJobIds`).
 *  - A complete answer seeds every pillar at 0 (a pillar with no work says "0", not nothing); a "0" never carries a "+".
 *  - "Any" and "Anyone" carry none (as drawn).
 */
export function chipWords(
  api: { cells: readonly CountCell[]; partial: boolean; recentJobIds?: readonly string[] } | undefined,
  running: ReadonlyArray<{ _id: string; pillar?: string; by?: "peakhour" | "person"; routine?: boolean }>,
  sel: Selection,
  searching: boolean,
): ChipWords {
  const out: ChipWords = { pillar: {}, status: {}, by: {} };
  if (!api || searching) return out;
  const counts = chipCounts(api.cells, uniqueRunning(running.filter((j) => !j.routine), new Set(api.recentJobIds ?? [])), sel, api.partial ? [] : ACTIVITY_PILLARS.map((p) => p.key).filter((k) => k !== "all"));
  for (const group of ["pillar", "status", "by"] as const) {
    for (const [key, n] of Object.entries(counts[group])) {
      if (key === "any" || key === "anyone") continue;
      const word = countWord(n, api.partial && includesApi(group, key, sel));
      if (word !== undefined) out[group][key] = word;
    }
  }
  return out;
}
