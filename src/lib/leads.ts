import type { InboxItem, InboxStatus } from "@/lib/api/inbox";

/**
 * Leads (Console redesign, lane L2): what the page decides about the Inbox items that are leads. There is no leads endpoint of its own; the
 * api files a lead as a `sup_inbox` row two ways, and both are read through `GET /v1/support/inbox`:
 *  - a LinkedIn lead-form submission: `kind: "lead"` with a `lead` payload (score, fit reasons, the form's answers);
 *  - a buying question in a LinkedIn comment: `kind: "question"`, `category: "lead"` (deliberately NOT `kind: "lead"`, so the win count is
 *    not inflated).
 * Website forms have no lead row yet (api gap), so no count for them is ever invented.
 */

export type LeadSource = "form" | "comment";
export type LeadBucket = "waiting_you" | "waiting_customer" | "done";
export type LeadChip = LeadBucket | "mine";

export const LEAD_CHIPS: ReadonlyArray<{ key: LeadChip; label: string }> = [
  { key: "waiting_you", label: "Waiting on you" },
  { key: "waiting_customer", label: "Waiting on customer" },
  { key: "done", label: "Done" },
  { key: "mine", label: "Mine" },
];

export const SOURCE_LABEL: Record<LeadSource, string> = { form: "LinkedIn lead form", comment: "Buying comment" };

/** Whether an inbox row is a lead. */
export function isLeadItem(item: Pick<InboxItem, "kind" | "category">): boolean {
  return item.kind === "lead" || (item.kind === "question" && item.category === "lead");
}

export const sourceOf = (item: Pick<InboxItem, "kind">): LeadSource => (item.kind === "lead" ? "form" : "comment");

/** Queued and being handled both wait on you; a customer's turn is its own; resolved and closed are done. */
export function bucketOf(status: InboxStatus): LeadBucket {
  if (status === "resolved" || status === "closed") return "done";
  if (status === "waiting_on_customer") return "waiting_customer";
  return "waiting_you";
}

export interface LeadRow {
  id: string;
  name: string;
  snippet: string;
  source: LeadSource;
  bucket: LeadBucket;
  status: InboxStatus;
  score: number | null;
  qualified: boolean | null;
  createdAt: string;
  /** The reply clock, in words, only while the lead waits on you. */
  clock: string | null;
  assignedToId: string | null;
  test: boolean;
  item: InboxItem;
}

/** "response overdue" / "reply within 3h", from the api's SLA. Null once someone has replied or the lead is not queued. */
export function replyClock(item: Pick<InboxItem, "sla" | "status">, now: Date): string | null {
  const due = item.sla?.firstResponseDueAt;
  if (!due || item.sla?.firstRespondedAt || item.status !== "queued") return null;
  const ms = new Date(due).getTime() - now.getTime();
  if (Number.isNaN(ms)) return null;
  if (ms <= 0) return "reply overdue";
  const hours = Math.round(ms / 3_600_000);
  return hours < 1 ? "reply within the hour" : `reply within ${hours}h`;
}

const cleanSubject = (s: string | undefined) => (s ?? "").replace(/^(Comment lead|New LinkedIn lead|Test lead)\s*[—-]?\s*/i, "").trim();

export function toLeadRow(item: InboxItem, now: Date): LeadRow {
  const bucket = bucketOf(item.status);
  const name = item.contact?.name || item.contact?.email || item.contact?.handle || (item.kind === "lead" ? "LinkedIn lead" : "Someone who wants to buy");
  return {
    id: item._id,
    name,
    snippet: item.kind === "lead" ? (item.body ?? cleanSubject(item.subject)) : cleanSubject(item.subject) || (item.body ?? ""),
    source: sourceOf(item),
    bucket,
    status: item.status,
    score: typeof item.lead?.score === "number" ? item.lead.score : null,
    qualified: typeof item.lead?.qualified === "boolean" ? item.lead.qualified : null,
    createdAt: item.createdAt,
    clock: bucket === "waiting_you" ? replyClock(item, now) : null,
    assignedToId: item.assignedToId ?? null,
    test: item.lead?.testLead === true,
    item,
  };
}

const PRIORITY_RANK: Record<InboxItem["priority"], number> = { urgent: 0, high: 1, normal: 2, low: 3 };

/** The leads of both reads, hot first (priority, then newest), each lead once. */
export function mergeLeads(forms: readonly InboxItem[], questions: readonly InboxItem[], now: Date): LeadRow[] {
  const seen = new Set<string>();
  const rows: LeadRow[] = [];
  for (const item of [...forms, ...questions]) {
    if (!isLeadItem(item) || seen.has(item._id)) continue;
    seen.add(item._id);
    rows.push(toLeadRow(item, now));
  }
  return rows.sort((a, b) => PRIORITY_RANK[a.item.priority] - PRIORITY_RANK[b.item.priority] || b.createdAt.localeCompare(a.createdAt));
}

export function leadsForChip(rows: readonly LeadRow[], chip: LeadChip, userId: string | null | undefined): LeadRow[] {
  if (chip === "mine") return rows.filter((r) => userId != null && r.assignedToId === userId && r.bucket !== "done");
  return rows.filter((r) => r.bucket === chip);
}

export function chipCounts(rows: readonly LeadRow[], userId: string | null | undefined): Record<LeadChip, number> {
  return {
    waiting_you: leadsForChip(rows, "waiting_you", userId).length,
    waiting_customer: leadsForChip(rows, "waiting_customer", userId).length,
    done: leadsForChip(rows, "done", userId).length,
    mine: leadsForChip(rows, "mine", userId).length,
  };
}

export function chipFromParam(v: string | null | undefined): LeadChip {
  return LEAD_CHIPS.some((c) => c.key === v) ? (v as LeadChip) : "waiting_you";
}

/**
 * Whether to say "no LinkedIn lead-form lead has arrived yet": only once the read has SUCCEEDED and holds no form lead. A failed or
 * unfinished read says nothing (a banner there would claim a fact nobody has checked).
 */
export function noFormLeadYet(readOk: boolean, rows: readonly LeadRow[]): boolean {
  return readOk && !rows.some((r) => r.source === "form" && !r.test);
}

/** Leads per source over the last `days` days (by when they arrived). */
export function sourceCounts(rows: readonly LeadRow[], now: Date, days: number): Record<LeadSource, number> {
  const since = now.getTime() - days * 86_400_000;
  const out: Record<LeadSource, number> = { form: 0, comment: 0 };
  for (const r of rows) if (new Date(r.createdAt).getTime() >= since) out[r.source] += 1;
  return out;
}

/** "Not a lead" closes the row with this note, so the api's record says why it was closed. */
export const NOT_A_LEAD_NOTE = "Not a lead";
