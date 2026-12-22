import type { InboxItem, InboxStatus } from "@/lib/api/inbox";

/**
 * Leads (Console redesign, lane L2): what the page decides about the Inbox items that are leads. There is no leads endpoint of its own; the
 * api files a lead as a `sup_inbox` row two ways, and both are read through `GET /v1/support/inbox`:
 *  - a LinkedIn lead-form submission: `kind: "lead"` with a `lead` payload (score, fit reasons, the form's answers);
 *  - a buying question in a LinkedIn comment: `kind: "question"`, `category: "lead"` (deliberately NOT `kind: "lead"`, so the win count is
 *    not inflated).
 *  - a website form (`source: website`) and a company someone started a lead from (`source: other`) are `kind: "lead"` rows too.
 * No count is ever invented: every number here is a count of rows the api returned.
 */

export type LeadSource = "form" | "comment" | "website" | "company";
export type LeadBucket = "waiting_you" | "waiting_customer" | "done";
export type LeadChip = LeadBucket | "mine";

export const LEAD_CHIPS: ReadonlyArray<{ key: LeadChip; label: string }> = [
  { key: "waiting_you", label: "Waiting on you" },
  { key: "waiting_customer", label: "Waiting on customer" },
  { key: "done", label: "Done" },
  { key: "mine", label: "Mine" },
];

export const SOURCE_LABEL: Record<LeadSource, string> = { form: "LinkedIn lead form", comment: "Buying comment", website: "Website form", company: "Started from a company" };

/** Whether an inbox row is a lead. */
export function isLeadItem(item: Pick<InboxItem, "kind" | "category">): boolean {
  return item.kind === "lead" || (item.kind === "question" && item.category === "lead");
}

export function sourceOf(item: Pick<InboxItem, "kind"> & { source?: string }): LeadSource {
  if (item.kind !== "lead") return "comment";
  if (item.source === "website") return "website";
  if (item.source === "other") return "company";
  return "form";
}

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
  /** What the owner thinks it may be worth; null when nobody has said. */
  value: number | null;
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
  const name = item.contact?.name || item.contact?.email || item.contact?.handle || (item.kind === "lead" ? (item.source === "website" ? "Website visitor" : "LinkedIn lead") : "Someone who wants to buy");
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
    value: typeof item.lead?.value === "number" ? item.lead.value : null,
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
  const out: Record<LeadSource, number> = { form: 0, comment: 0, website: 0, company: 0 };
  for (const r of rows) if (new Date(r.createdAt).getTime() >= since) out[r.source] += 1;
  return out;
}

/** "Not a lead" closes the row with this note, so the api's record says why it was closed. */
export const NOT_A_LEAD_NOTE = "Not a lead";

/**
 * Why a reply cannot be sent from here, in words; null when it can. Only email leaves Peakhour for a lead (a buying comment is answered where it
 * was written, and a test lead has nobody to answer). The api refuses the same cases; this only keeps the button honest.
 */
export function replyBlockReason(row: Pick<LeadRow, "test" | "source"> & { item: Pick<InboxItem, "contact"> }): string | null {
  if (row.test) return "This is a test lead. There is nobody to reply to.";
  if (!row.item.contact?.email) {
    return row.source === "comment" ? "Reply where they wrote to you, on the post. Comments have no email address." : "They left no email address, so there is nowhere to send a reply from here.";
  }
  return null;
}

/** A person's figure for a lead: 2 decimals at most. Null when the box is empty; NaN-safe. */
export function parseLeadValue(text: string): { ok: true; value: number | null } | { ok: false } {
  const t = text.replace(/[,\s]/g, "");
  if (t === "") return { ok: true, value: null };
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { ok: false };
  const n = Number(t);
  return n >= 0 && n <= 1_000_000_000 ? { ok: true, value: n } : { ok: false };
}
