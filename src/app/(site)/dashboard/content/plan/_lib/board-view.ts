import { ApiError } from "@/lib/api";
import type { PlanRecord } from "./plan-api";

export type BoardFilter = "all" | "mine" | "kept" | "stuck";
export const STUCK_DAYS = 5;

/** A record that has not moved for more than STUCK_DAYS while it waits on work or a person. */
export function isStuck(r: PlanRecord, now: number): boolean {
  if (r.stage === "idea" || r.stage === "scheduled" || r.stage === "posted" || !r.movedAt) return false;
  return now - Date.parse(r.movedAt) > STUCK_DAYS * 86_400_000;
}

export function filterBoard(items: readonly PlanRecord[], filter: BoardFilter, q: string, now: number): PlanRecord[] {
  const needle = q.trim().toLowerCase();
  return items.filter((r) => {
    if (filter === "kept" && !r.starred) return false;
    if (filter === "stuck" && !isStuck(r, now)) return false;
    return !needle || r.title.toLowerCase().includes(needle);
  });
}

/** The words of the banner for a refused Back to Ideas (the codes the api answers with). `null` for any other failure. */
export function backBanner(err: unknown): { text: string; calendar?: boolean } | null {
  if (!(err instanceof ApiError)) return null;
  switch (err.code) {
    case "APPROVED_CANNOT_MOVE_BACK":
      return { text: "An approved post can't be moved back. Open it to change it." };
    case "SCHEDULED_CANNOT_MOVE_BACK":
      return { text: "A scheduled post can't be moved back. Change its time in Calendar.", calendar: true };
    case "ONLY_SENDER_CAN_TAKE_BACK":
      return { text: "Only the person who sent this for an OK can take it back. Open it and ask for changes." };
    default:
      return null;
  }
}
