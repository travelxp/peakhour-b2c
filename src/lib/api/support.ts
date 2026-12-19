import { api } from "@/lib/api";

/**
 * Support: every call the Console Support page, the Raise a ticket dialog and the staff queue make, in one place.
 * Built from the SUPPORT contract (merchant routes under /v1/feedback, staff routes under /v1/cms/support). A change to the
 * api's shape is a change to this file only.
 */

export type TicketStatus = "new" | "working" | "waiting" | "done";
export type TicketOutcome = "fixed" | "answered" | "built" | "not_planned" | "duplicate";
export type TicketCategory = "bug" | "question" | "improvement" | "feature";
export type TicketUrgency = "urgent" | "high" | "normal";
export type Blocking = "yes" | "partly" | "no";
export type MerchantTab = "open" | "done" | "mine";
export type StaffTab = "open" | "mine" | "waiting" | "done";

export interface AttachmentRef {
  id: string;
  name: string;
  contentType: string;
  size: number;
  durationSec?: number;
}

export interface TicketListItem {
  _id: string;
  ticketNumber: string;
  title: string;
  category: TicketCategory;
  module?: string;
  moduleLabel?: string;
  status: TicketStatus;
  outcome?: TicketOutcome;
  createdAt: string;
  createdByName: string;
  mine: boolean;
  lastActivityAt?: string;
  replyTimeLabel?: string;
}

export interface TicketList {
  items: TicketListItem[];
  counts: { open: number; done: number; mine: number };
  nextCursor?: string | null;
}

export interface TicketComment {
  _id: string;
  /** reply = from Peakhour, customer = from the business, line = a status line, status_change = older status line. */
  type: "reply" | "customer" | "line" | "status_change" | "note" | "ai_analysis";
  body: string;
  internal?: boolean;
  createdByName?: string;
  createdAt: string;
  attachments?: AttachmentRef[];
  /** True when the signed-in person wrote it (a customer message). */
  mine?: boolean;
  /** Display name of whoever wrote it. */
  author?: string;
}

export interface TicketContext {
  url?: string;
  pageLabel?: string;
  module?: string;
  entityType?: string;
  entityId?: string;
  viewport?: string;
  userAgent?: string;
  role?: string;
  appVersion?: string;
  timeZone?: string;
  lastError?: { message: string; requestId?: string; path?: string; at?: string; digest?: string };
}

export interface TicketDetail {
  _id: string;
  ticketNumber: string;
  title?: string;
  category: TicketCategory;
  module?: string;
  moduleLabel?: string;
  status: TicketStatus;
  outcome?: TicketOutcome;
  description: string;
  blocking?: Blocking;
  attachments?: AttachmentRef[];
  context?: TicketContext;
  createdAt: string;
  createdByName: string;
  mine?: boolean;
  reopenUntil?: string;
  replyTimeLabel?: string;
  /** "Meera from Peakhour" */
  assignedFirstName?: string;
  resolution?: { notes?: string };
  comments?: TicketComment[];
}

export interface TicketSummary {
  open: number;
  waitingOnYou: number;
}

export interface CreateTicketBody {
  category: TicketCategory;
  description: string;
  context: TicketContext;
  blocking?: Blocking;
  attachmentIds?: string[];
  joinKnownIssueId?: string;
}

export interface CreatedTicket {
  _id: string;
  ticketNumber: string;
  status: TicketStatus;
  replyTimeLabel?: string;
  replyDueAt?: string;
}

export interface MatchResult {
  knownIssue: { id: string; title: string } | null;
  answer: { text: string; sourceLabel?: string } | null;
}

export interface UploadSlot {
  attachmentId: string;
  uploadUrl: string;
  headers?: Record<string, string>;
  expiresAt: string;
}

export interface ReadyAttachment {
  attachmentId: string;
  name: string;
  contentType: string;
  size: number;
}

export const supportApi = {
  summary: () => api.get<TicketSummary>("/v1/feedback/summary"),
  list: (tab: MerchantTab, cursor?: string) => api.get<TicketList>("/v1/feedback", { tab, ...(cursor ? { cursor } : {}) }),
  detail: (id: string) => api.get<TicketDetail>(`/v1/feedback/${id}`),
  create: (body: CreateTicketBody) => api.post<CreatedTicket>("/v1/feedback", body),
  reply: (id: string, body: { body: string; attachmentIds?: string[] }) => api.post<TicketComment>(`/v1/feedback/${id}/replies`, body),
  reopen: (id: string) => api.post<unknown>(`/v1/feedback/${id}/reopen`, {}),
  match: (body: { category: TicketCategory; description: string; module?: string }) => api.post<MatchResult>("/v1/feedback/match", body),
  startUpload: (file: { name: string; contentType: string; size: number; durationSec?: number }) => api.post<UploadSlot>("/v1/feedback/attachments", file),
  completeUpload: (id: string) => api.post<ReadyAttachment>(`/v1/feedback/attachments/${id}/complete`, {}),
  attachmentUrl: (id: string) => api.get<{ url: string; expiresAt: string }>(`/v1/feedback/attachments/${id}/url`),
};

// ── Staff (CMS surface) ─────────────────────────────────────

export interface StaffTicketItem {
  _id: string;
  ticketNumber: string;
  title: string;
  category: TicketCategory;
  module?: string;
  moduleLabel?: string;
  status: TicketStatus;
  urgency: TicketUrgency;
  urgencyReason?: string;
  replyDueAt?: string;
  overdue?: boolean;
  /** Milliseconds the ticket has been waiting (since it was raised, or since we asked the customer). */
  waitingFor: number;
  businessId: string;
  businessName: string;
  orgName?: string;
  createdByName: string;
  assignedToId?: string;
  assignedToName?: string;
  duplicateOfId?: string;
  knownIssue?: { title: string; active: boolean };
}

export interface StaffTicketList {
  items: StaffTicketItem[];
  counts: { open: number; mine: number; waiting: number; done: number };
  nextCursor?: string | null;
}

export interface StaffAnalysis {
  severity?: string;
  rootCauseHypothesis?: string;
  suggestedActions?: Array<{ action: string; priority?: string; effort?: string }>;
  summary?: string;
  analyzedAt?: string;
}

export interface StaffTicketDetail extends Omit<StaffTicketItem, "knownIssue"> {
  description: string;
  blocking?: Blocking;
  attachments?: AttachmentRef[];
  context?: TicketContext;
  createdAt: string;
  outcome?: TicketOutcome;
  doneAt?: string;
  urgencySetBy?: "peakhour" | "staff";
  firstReplyAt?: string;
  knownIssue?: { title: string; active: boolean };
  raiser?: { name: string; role?: string };
  aiAnalysis?: StaffAnalysis;
  comments?: TicketComment[];
  duplicates?: { count: number; items: Array<{ _id: string; ticketNumber: string; title: string; businessName?: string }> };
  duplicateOf?: { _id: string; ticketNumber: string; title: string; businessName?: string } | null;
  /** Peakhour's own read of who else reported the same thing; staff join them with "Join them". */
  similar?: Array<{ _id: string; ticketNumber: string; title: string; businessName?: string }>;
}

export interface StaffMember {
  _id: string;
  name: string;
}

export interface StaffListParams {
  /** "all" searches every tab (an exact ticket-number lookup). */
  tab: StaffTab | "all";
  q?: string;
  category?: TicketCategory | "";
  urgency?: TicketUrgency | "";
  cursor?: string;
}

const staffBase = "/v1/cms/support";

export const staffSupportApi = {
  list: (p: StaffListParams) => {
    const params: Record<string, string> = { tab: p.tab };
    if (p.q?.trim()) params.q = p.q.trim();
    if (p.category) params.category = p.category;
    if (p.urgency) params.urgency = p.urgency;
    if (p.cursor) params.cursor = p.cursor;
    return api.get<StaffTicketList>(`${staffBase}/tickets`, params);
  },
  detail: (id: string) => api.get<StaffTicketDetail>(`${staffBase}/tickets/${id}`),
  staff: () => api.get<StaffMember[]>(`${staffBase}/staff`),
  take: (id: string) => api.post<unknown>(`${staffBase}/tickets/${id}/take`, {}),
  patch: (id: string, body: { assignedToId?: string | null; urgency?: TicketUrgency; status?: "working" | "waiting" }) => api.patch<unknown>(`${staffBase}/tickets/${id}`, body),
  message: (id: string, body: { body: string; audience: "customer" | "team"; waitForCustomer?: boolean; attachmentIds?: string[] }) => api.post<unknown>(`${staffBase}/tickets/${id}/messages`, body),
  done: (id: string, body: { outcome: TicketOutcome; note?: string; duplicateOfId?: string }) => api.post<unknown>(`${staffBase}/tickets/${id}/done`, body),
  link: (id: string, duplicateOfId: string) => api.post<unknown>(`${staffBase}/tickets/${id}/link`, { duplicateOfId }),
  setKnown: (id: string, body: { title: string; active: boolean }) => api.put<unknown>(`${staffBase}/tickets/${id}/known`, body),
  analyze: (id: string) => api.post<unknown>(`${staffBase}/tickets/${id}/analyze`, {}),
  attachmentUrl: (id: string) => api.get<{ url: string; expiresAt: string }>(`${staffBase}/attachments/${id}/url`),
};
