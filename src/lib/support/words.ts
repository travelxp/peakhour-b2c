import type { StatusTone } from "@/components/console/status-pill";
import type { TicketCategory, TicketOutcome, TicketStatus, TicketUrgency } from "@/lib/api/support";

/** The words Support uses, in one place so the merchant page, the staff queue and the dialog agree. */

const STATUS: Record<TicketStatus, { label: string; staffLabel: string; tone: StatusTone }> = {
  new: { label: "New", staffLabel: "New", tone: "med" },
  working: { label: "Working on it", staffLabel: "Working on it", tone: "info" },
  waiting: { label: "Waiting on you", staffLabel: "Waiting on customer", tone: "gold" },
  done: { label: "Done", staffLabel: "Done", tone: "ok" },
};

/** An unknown status from a newer api still shows its own words, never a blank pill. */
export function statusWords(status: string, side: "merchant" | "staff" = "merchant"): { label: string; tone: StatusTone } {
  const s = STATUS[status as TicketStatus];
  if (!s) return { label: status.replace(/_/g, " "), tone: "med" };
  return { label: side === "staff" ? s.staffLabel : s.label, tone: s.tone };
}

const OUTCOME: Record<TicketOutcome, string> = {
  fixed: "Fixed",
  answered: "Answered",
  built: "Built",
  not_planned: "Not planned",
  duplicate: "Same as another ticket",
};
export const OUTCOMES: ReadonlyArray<{ key: TicketOutcome; label: string; short: string }> = [
  { key: "fixed", label: "Fixed", short: "Fixed" },
  { key: "answered", label: "Answered", short: "Answered" },
  { key: "built", label: "Built", short: "Built" },
  { key: "not_planned", label: "Not planned", short: "Not planned" },
  { key: "duplicate", label: "Same as another ticket", short: "Same as another" },
];
export const outcomeWords = (o: string | undefined): string => (o ? (OUTCOME[o as TicketOutcome] ?? o.replace(/_/g, " ")) : "");

/** "Done · Fixed" (the pill on a finished ticket). */
export function doneWords(outcome: string | undefined): string {
  return outcome ? `Done · ${outcomeWords(outcome)}` : "Done";
}

const KIND: Record<string, string> = { bug: "Problem", question: "Question", improvement: "Improvement", feature: "Improvement" };
export const kindWords = (c: TicketCategory | string): string => KIND[c] ?? c;

export const URGENCY: Record<TicketUrgency, { label: string; tone: StatusTone }> = {
  urgent: { label: "Urgent", tone: "crit" },
  high: { label: "High", tone: "high" },
  normal: { label: "Normal", tone: "med" },
};
export const urgencyWords = (u: string): { label: string; tone: StatusTone } => URGENCY[u as TicketUrgency] ?? { label: u, tone: "med" };

/** "Problem · Commerce › Stock" (kind and area are one line of text, not two tags). */
export function kindAndArea(category: string, moduleLabel?: string): string {
  return moduleLabel ? `${kindWords(category)} · ${moduleLabel}` : kindWords(category);
}

/** "#0412" from "0412" or "#0412"; any prefix the api uses (FB-0412) is kept. */
export const ticketLabel = (n: string | null | undefined): string => (n ? `#${n.replace(/^#/, "")}` : "#");

/** The first line of what they wrote, for a row's title when the api sent none. */
export function titleOf(t: { title?: string; description?: string }): string {
  const own = t.title?.trim();
  if (own) return own;
  const first = (t.description ?? "").split(/\r?\n/).find((l) => l.trim()) ?? "";
  return first.trim().slice(0, 120) || "Untitled ticket";
}

export function firstName(name: string | undefined | null, fallback = "them"): string {
  return name?.trim().split(/\s+/)[0] || fallback;
}

/** How long a ticket has waited: "35 min", "3 h", "2 days". */
export function waitingWords(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} days`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const isImage = (contentType: string): boolean => contentType.startsWith("image/");
export const isVideo = (contentType: string): boolean => contentType.startsWith("video/");

export function fileTypeLabel(contentType: string): string {
  switch (contentType) {
    case "image/png": return "PNG";
    case "image/jpeg": return "JPG";
    case "image/webp": return "WEBP";
    case "video/mp4": return "MP4";
    case "video/webm": return "WEBM";
    default: return "FILE";
  }
}
