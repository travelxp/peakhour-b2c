import type { StaffTicketDetail, StaffTicketItem, TicketComment } from "@/lib/api/support";
import { waitingWords } from "@/lib/support/words";

/** The staff queue's rules that need no screen. */

export const KIND_FILTERS = [
  { key: "", label: "Any kind" },
  { key: "bug", label: "Problem" },
  { key: "question", label: "Question" },
  { key: "improvement", label: "Improvement" },
] as const;

export const parseKind = (v: string | null | undefined): "" | "bug" | "question" | "improvement" => (v === "bug" || v === "question" || v === "improvement" ? v : "");

/** "35 min" and whether to draw it red: only a ticket past its reply time is red, however long it has waited. */
export function waitCell(t: Pick<StaffTicketItem, "waitingFor" | "overdue" | "status">): { text: string; late: boolean } {
  return { text: waitingWords(t.waitingFor), late: t.status !== "done" && t.overdue === true };
}

/** "Reply due in 2 h", "Reply overdue by 35 min", or null for a finished ticket. */
export function dueLine(t: Pick<StaffTicketDetail, "status" | "replyDueAt" | "firstReplyAt">, now = Date.now()): string | null {
  if (t.status === "done" || t.firstReplyAt || !t.replyDueAt) return null;
  const diff = Date.parse(t.replyDueAt) - now;
  if (Number.isNaN(diff)) return null;
  return diff >= 0 ? `Reply due in ${waitingWords(diff)}` : `Reply overdue by ${waitingWords(-diff)}`;
}

/** Everything the team sees in the thread except the analysis row (that has its own card). */
export function staffThread(comments: readonly TicketComment[] | undefined): TicketComment[] {
  return (comments ?? [])
    .filter((c) => c.type !== "ai_analysis")
    .slice()
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** A link to the page the customer was on, only when it is a real http(s) address (never a script or a data link). */
export function safePageUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The words "Mark done" needs: a note is optional, but a duplicate needs the ticket it is the same as. */
export function doneBlocker(outcome: string, duplicateOfId: string | undefined): string | null {
  if (outcome === "duplicate" && !duplicateOfId) return "Choose the ticket this is the same as.";
  return null;
}
