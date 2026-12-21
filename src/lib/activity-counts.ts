/** Pure: the numbers on the Activity filter chips. Faceted: a chip's number is what pressing it would list GIVEN the other two groups' chips, so the chips never promise a list that is empty. */
import type { ActivityPillar, ByFilter, StatusFilter } from "@/lib/activity";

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
export function chipCounts(finished: readonly CountCell[], running: ReadonlyArray<{ pillar?: string; by?: "peakhour" | "person" }>, sel: Selection): ChipCounts {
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
  const pillars = new Set(cells.map((c) => c.pillar));
  out.pillar.all = sum((c) => ok.status(c) && ok.by(c));
  for (const p of pillars) out.pillar[p] = sum((c) => c.pillar === p && ok.status(c) && ok.by(c));
  out.status.any = sum((c) => ok.pillar(c) && ok.by(c));
  for (const s of STATUSES) out.status[s] = sum((c) => c.status === s && ok.pillar(c) && ok.by(c));
  out.by.anyone = sum((c) => ok.pillar(c) && ok.status(c));
  out.by.peakhour = sum((c) => c.by === "peakhour" && ok.pillar(c) && ok.status(c));
  out.by.person = sum((c) => c.by === "person" && ok.pillar(c) && ok.status(c));
  return out;
}

/** "186", or "186+" when the api could not count everything ("at least"). Never shown for a chip with nothing to count behind it unknown. */
export const countWord = (n: number | undefined, partial: boolean): string | undefined => (n === undefined ? undefined : `${n.toLocaleString("en-US")}${partial ? "+" : ""}`);
