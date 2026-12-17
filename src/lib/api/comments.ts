import { api } from "@/lib/api";
import type { CommentChannel } from "@/lib/content-comments";

/**
 * /v1/comments (peakhour-api routes/comments): the status every comment shares with Leads and Inbox, the draft, the similar-comment check and the replies waiting for an OK.
 * Types mirror the api's services/comments. The comment itself is never sent back or kept here: only its id.
 */
export type HandoffKind = "lead" | "support";

export interface CommentRef {
  channel: CommentChannel;
  commentKey: string;
}

export interface CommentState extends CommentRef {
  state?: "answered" | "done";
  handoff?: { kind: HandoffKind; inboxId: string; status: string; open: boolean; assignedToId?: string; resolvedAs?: string };
}

export interface RepeatOffer {
  text: string;
  times: number;
}

export interface CheckItem extends CommentRef {
  postKey?: string;
  owner?: string;
  author?: string;
  personId?: string;
  text: string;
  city?: string;
  product?: string;
}

export interface CheckOutcome extends CommentRef {
  result: "ready" | "sent" | "none" | "skipped";
  skipped?: string;
  savedReplyId?: string;
  replyText?: string;
  missing?: string[];
}

export interface CheckRun {
  outcomes: CheckOutcome[];
  stopped?: "no_peaks" | "not_priced" | "model_down";
  peaks: number;
  checked: number;
}

export interface ReadyReply {
  id: string;
  channel: CommentChannel;
  commentKey: string;
  postKey?: string;
  savedReplyId?: string;
  savedReplyTitle?: string;
  replyText: string;
  checkedAt: string;
}

const BASE = "/v1/comments";

export const commentsApi = {
  states: (items: CommentRef[]) => api.post<{ states: CommentState[] }>(`${BASE}/states`, { items }),
  setState: (ref: CommentRef, state: "answered" | "done" | "open", replyText?: string) => api.post<{ repeat?: RepeatOffer }>(`${BASE}/state`, { ...ref, state, ...(replyText ? { replyText } : {}) }),
  handoff: (ref: CommentRef, kind: HandoffKind, postKey?: string) => api.post<{ inboxId: string; created: boolean }>(`${BASE}/handoff`, { ...ref, kind, ...(postKey ? { postKey } : {}) }),
  draft: (body: { app: "instagram" | "facebook" | "x"; commentText: string; postText?: string }) => api.post<{ reply: string; rationale: string }>(`${BASE}/draft`, body),
  check: (items: CheckItem[]) => api.post<CheckRun>(`${BASE}/check`, { items }),
  ready: () => api.get<{ replies: ReadyReply[] }>(`${BASE}/ready`),
  resolveReady: (ids: string[], state: "sent" | "dismissed") => api.post<{ changed: number }>(`${BASE}/ready/resolve`, { ids, state }),
};
