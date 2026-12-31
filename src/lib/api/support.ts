import { api } from "@/lib/api";

/**
 * Support: every call the Console Support page, the Raise a ticket dialog and the staff queue make, in one place.
 * Built from the SUPPORT contract (merchant routes under /v1/feedback, staff routes under /v1/cms/support). A change to the
 * api's shape is a change to this file only.
 */

export type TicketStatus = "new" | "working" | "waiting" | "done";
export type TicketOutcome = "fixed" | "answered" | "built" | "not_planned" | "duplicate";
export type TicketCategory = "bug" | "question" | "improvement" | "feature";
export type Blocking = "yes" | "partly" | "no";
export type MerchantTab = "open" | "done" | "mine";

export interface AttachmentRef {
  id: string;
  name: string;
  contentType: string;
  size: number;
  durationSec?: number;
}

export interface TicketListItem {
  _id: string;
  ticketNumber: string | null;
  title: string;
  category: TicketCategory;
  module: string | null;
  moduleLabel: string;
  status: TicketStatus;
  outcome?: TicketOutcome;
  createdAt: string;
  createdByName: string;
  mine: boolean;
  lastActivityAt: string;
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
  /** Staff detail only: a team note the customer never sees. */
  internal?: boolean;
  createdAt: string;
  attachments?: AttachmentRef[];
  /** True when the signed-in person wrote it. */
  mine?: boolean;
  /** The side that wrote it. */
  author?: "customer" | "peakhour";
  /** What to show: "Meera from Peakhour" / "Peakhour" / the business's own person (merchant side); the raw name (staff side). */
  authorName?: string;
  /** Merchant detail only. */
  byPeakhour?: boolean;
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
  ticketNumber: string | null;
  title: string;
  category: TicketCategory;
  module: string | null;
  moduleLabel: string;
  status: TicketStatus;
  outcome?: TicketOutcome;
  /** The note the customer reads when it is done. */
  doneNote?: string;
  lastActivityAt?: string;
  canReopen?: boolean;
  description: string;
  blocking?: Blocking;
  attachments?: AttachmentRef[];
  context?: TicketContext;
  createdAt: string;
  createdByName: string;
  mine?: boolean;
  reopenUntil?: string;
  replyTimeLabel?: string;
  assignedFirstName?: string;
  /** "Meera from Peakhour" */
  assignedLabel?: string;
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
  /** A question sent after Peakhour's free answer was shown (the team reads it knowing that). */
  answerShown?: boolean;
  /** "Let Peakhour support look" was ticked (owners and admins only). */
  letSupportLook?: true;
}

export interface CreatedTicket {
  _id: string;
  ticketNumber: string;
  status: TicketStatus;
  replyTimeLabel?: string;
  replyDueAt?: string;
  /** Only when "Let Peakhour support look" was ticked: whether they now can. */
  supportCanLook?: boolean;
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
  list: (tab: MerchantTab, cursor?: string) => api.get<TicketList>("/v1/feedback", { tab, ...(cursor ? { cursor } : {}) }),
  detail: (id: string) => api.get<TicketDetail>(`/v1/feedback/${id}`),
  create: (body: CreateTicketBody) => api.post<CreatedTicket>("/v1/feedback", body),
  reply: (id: string, body: { body: string; attachmentIds?: string[] }) => api.post<TicketComment>(`/v1/feedback/${id}/replies`, body),
  reopen: (id: string) => api.post<unknown>(`/v1/feedback/${id}/reopen`, {}),
  match: (body: { category: TicketCategory; description: string; module?: string }, signal?: AbortSignal) =>
    signal ? api.request<MatchResult>("/v1/feedback/match", { method: "POST", body: JSON.stringify(body), signal }) : api.post<MatchResult>("/v1/feedback/match", body),
  startUpload: (file: { name: string; contentType: string; size: number; durationSec?: number }) => api.post<UploadSlot>("/v1/feedback/attachments", file),
  completeUpload: (id: string) => api.post<ReadyAttachment>(`/v1/feedback/attachments/${id}/complete`, {}),
  attachmentUrl: (id: string) => api.get<{ url: string; expiresAt: string }>(`/v1/feedback/attachments/${id}/url`),
};
