import { ApiError } from "@/lib/api";
import { createSource } from "../api";
import type { CreateSourceInput } from "../types";

export interface BulkOutcome {
  added: number;
  /** Already on the list: not a failure. */
  already: number;
  /** The ones that did not go in, each with the reason the api gave, so one of them can be tried again. */
  failed: { input: CreateSourceInput; message: string }[];
  /** A 402 on any row: the plan changed while adding; every row after it would say the same. */
  notInPlan: boolean;
}

/**
 * Add many sources, ten at a time, telling the caller how far it got. Never throws on one bad row: a row that is refused is counted and listed so it can be tried again.
 * A 409 is "already on your list" (not a failure); a 402 stops the rest, since each would be refused the same way.
 */
export async function bulkAdd(rows: CreateSourceInput[], onProgress?: (done: number, total: number) => void, batch = 10): Promise<BulkOutcome> {
  const out: BulkOutcome = { added: 0, already: 0, failed: [], notInPlan: false };
  for (let i = 0; i < rows.length; i += batch) {
    const chunk = rows.slice(i, i + batch);
    const settled = await Promise.allSettled(chunk.map((r) => createSource(r)));
    settled.forEach((s, j) => {
      const input = chunk[j]!;
      if (s.status === "fulfilled") out.added += 1;
      else if (s.reason instanceof ApiError && s.reason.status === 409) out.already += 1;
      else if (s.reason instanceof ApiError && s.reason.status === 402) {
        out.notInPlan = true;
        out.failed.push({ input, message: "Not in your subscription yet." });
      } else out.failed.push({ input, message: s.reason instanceof ApiError ? s.reason.message : "Couldn't be added." });
    });
    onProgress?.(Math.min(i + batch, rows.length), rows.length);
    if (out.notInPlan) {
      for (const r of rows.slice(i + batch)) out.failed.push({ input: r, message: "Not in your subscription yet." });
      break;
    }
  }
  return out;
}

/** The banner sentence: "15 added, 2 were already on your list, 1 failed: x could not be added." */
export function outcomeWords(o: BulkOutcome): { lead: string; rest: string } {
  const parts: string[] = [];
  if (o.added) parts.push(`${o.added} added`);
  if (o.already) parts.push(o.already === 1 ? "1 was already on your list" : `${o.already} were already on your list`);
  if (o.failed.length) parts.push(`${o.failed.length} failed`);
  const lead = parts.join(", ") || "Nothing to add";
  if (o.failed.length === 0) return { lead, rest: "" };
  const first = o.failed[0]!.input.identifier;
  return { lead: `${lead}:`, rest: o.failed.length === 1 ? `${first} could not be added.` : `${first} and ${o.failed.length - 1} more could not be added.` };
}
