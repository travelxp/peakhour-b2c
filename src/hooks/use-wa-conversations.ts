"use client";

import { keepWithinBusiness } from "@/lib/wa-conversation-export";
import { useInfiniteQuery, useQuery, useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { listParams, storefrontChatsOptions, waConversationsOptions, type ListView, type StorefrontListPage, type WaListPage } from "@/lib/inbox-list-queries";
// the list view and its query string live with the query options (lib/inbox-list-queries.ts)
export { listParams };
export type { ListView };
import { useAuth } from "@/providers/auth-provider";
import type { CustomerPanelData, InboxPrices } from "@/lib/inbox-customer";
import type { InboxState } from "@/lib/inbox-view";
import { dmStatusQuery, type DmStatus } from "@/lib/meta-dm";
import type { Priority, ResponseTimer, ThreadAssignee, ThreadCsat, Viewer } from "@/lib/inbox-desk";
import type { MessageMedia, ProductHit } from "@/lib/inbox-media";
import type { OrderRequestDecision, OrderRequestDecisionResult } from "@/lib/order-request";
import { isStorefrontThread, storefrontMount, storefrontReplyRequest, storefrontResumeBody, type StorefrontDelivery, type StorefrontHandover } from "@/lib/storefront-handover";
import {
  replyRequest,
  resumeBody,
  threadPollInterval,
  type ReplyPayload,
  type ReplyResult,
  type StudioTemplate,
} from "@/lib/wa-inbox-reply";

/** A WhatsApp conversation summary (list row). */
export interface WaConversation {
  threadId: string;
  /** Which channel the thread is on. Absent = an older api (WhatsApp). */
  channel?: "whatsapp" | "messenger" | "instagram" | "x";
  waId: string;
  contactName: string | null;
  status: string;
  updatedAt: string | null;
  lastInboundAt: string | null;
  preview: string;
  /** Under a legal hold (H1), and how: by name or because the whole business is. null = not held; absent = an older api. */
  held?: "conversation" | "business" | null;
  /** Inbox phase 1: the assistant handed it to the team and nobody has picked it up. Absent = an older api. */
  needsYou?: boolean;
  /** Inbox phase 2: Open / Needs you / Done. Absent = an older api. */
  state?: InboxState;
  /** Team desk (I3a): who it is assigned to, its tags, and the first-reply timer (only in Needs you). Absent = an older api. */
  assignee?: ThreadAssignee | null;
  tagIds?: string[];
  timer?: ResponseTimer | null;
  /** Team desk parity (SA-10): flagged high by a person, and who has it open now. Absent = an older api. */
  priority?: Priority;
  viewers?: Viewer[];
}

/** A storefront chat summary (list row): a web visitor talking to the assistant on the store. Read-only. */
export interface StorefrontChat {
  threadId: string;
  channel: "storefront";
  /** Always "Storefront visitor": the row holds no name. */
  contactName: string;
  status: string;
  updatedAt: string | null;
  preview: string;
  held?: "conversation" | "business" | null;
  /** Inbox phase 2: Open or Done (a storefront chat is never "Needs you"). */
  state?: InboxState;
  /** The merchant's own "Test on your store" chat. */
  test?: boolean;
  /** Team desk (I3a): who it is assigned to, its tags, and the first-reply timer (only in Needs you). Absent = an older api. */
  assignee?: ThreadAssignee | null;
  tagIds?: string[];
  timer?: ResponseTimer | null;
  /** Team desk parity (SA-10): flagged high by a person, and who has it open now. Absent = an older api. */
  priority?: Priority;
  viewers?: Viewer[];
}

/** One storefront chat in full. `readOnly`: a web visitor cannot be messaged back. */
export interface StorefrontThread {
  threadId: string;
  channel: "storefront";
  contactName: string;
  status: string;
  held?: "conversation" | "business" | null;
  state?: InboxState;
  doneAt?: string | null;
  test?: boolean;
  /** Team desk (I3a): who it is assigned to, its tags, and the first-reply timer (only in Needs you). Absent = an older api. */
  assignee?: ThreadAssignee | null;
  tagIds?: string[];
  timer?: ResponseTimer | null;
  /** Team desk parity (SA-10): flagged high by a person, and who has it open now. Absent = an older api. */
  priority?: Priority;
  viewers?: Viewer[];
  /** SA-9: false only while the chat is with the team (escalated). True for an assistant chat and for the merchant's own test chat. */
  readOnly: boolean;
  /** SA-9: the compare-and-set version Resume sends. */
  statusVersion?: number;
  visitorHere?: boolean;
  delivery?: StorefrontDelivery;
  /** Editors and above only. */
  contactEmail?: string | null;
  hasContactEmail?: boolean;
  /** The package the assistant prepared when it handed the chat over; null when it was not handed over. */
  handover?: StorefrontHandover | null;
  /** What the shopper needs from the team, when the assistant handed the chat over. `at` is when. Cleared by a hand-back. */
  handOverNote?: { text: string; at: string | null } | null;
  summary?: { text: string; at: string | null } | null;
  /** OR-X step 3: the shopper's order request waiting for the team, same shape as on a WhatsApp thread. Read with `readOrderRequest`; absent = an older api. */
  orderRequest?: unknown;
  /** OR-X step 3: true when the chat is escalated ONLY because an order request waits for the merchant, and the assistant still answers. Absent = escalated means the team has it. */
  waitsForDecision?: boolean;
  messages: Array<{ role: string; content: string; timestamp: string | null; source?: "phone" | "inbox"; authorUserId?: string | null }>;
}

/** The mount a thread id belongs to: a storefront chat has its own tree, not behind the WhatsApp availability gate. */
function mountOf(threadId: string): string {
  return isStorefrontThread(threadId) ? storefrontMount(threadId) : `${BASE}/${encodeURIComponent(threadId)}`;
}

/** The queries to re-read after something changed one thread. */
function invalidateThread(qc: ReturnType<typeof useQueryClient>, biz: string, threadId: string) {
  if (isStorefrontThread(threadId)) {
    void qc.invalidateQueries({ queryKey: ["storefront-chats", biz] });
    void qc.invalidateQueries({ queryKey: ["storefront-thread", biz, threadId] });
  } else {
    void qc.invalidateQueries({ queryKey: ["wa-conversations", biz] });
    void qc.invalidateQueries({ queryKey: ["wa-thread", biz, threadId] });
  }
}

export interface WaMessage {
  role: "user" | "assistant" | "merchant";
  content: string;
  timestamp: string | null;
  /** WA T3: `inbox` = a team member wrote it from the Inbox; `phone` = the
   *  business's own WhatsApp app (and every assistant or shopper line). */
  source?: "phone" | "inbox";
  /** WA T3: the team member who wrote an Inbox line; null from the Shopify admin. */
  authorUserId?: string | null;
  /** Inbox rich messages: a photo, voice note, video, document or sticker on this line; null on every other. Absent = an older api. */
  media?: MessageMedia | null;
}

export interface WaThread {
  threadId: string;
  channel?: "whatsapp" | "messenger" | "instagram" | "x";
  contactName: string | null;
  status: string;
  /** WA T3: the shopper's last message. */
  lastInboundAt?: string | null;
  /** WA T3: when free text stops being allowed; null = the window is closed. */
  replyWindowEndsAt?: string | null;
  /** WA T2's compare-and-set version, on the read since api#1530 (see `resumeBody`). */
  statusVersion?: number;
  /** Legal hold (H1): by name, or because the whole business is held; null = not held. */
  held?: "conversation" | "business" | null;
  /** Inbox phase 1: handed to the team by the assistant and not yet picked up. */
  needsYou?: boolean;
  /** Inbox phase 2: Open / Needs you / Done, and when a person marked it Done (while it still counts). */
  state?: InboxState;
  doneAt?: string | null;
  /** When the thread last changed (the api compares it when a person marks the conversation Done). */
  updatedAt?: string | null;
  /** Team desk (I3a): who it is assigned to, its tags, and the first-reply timer (only in Needs you). Absent = an older api. */
  assignee?: ThreadAssignee | null;
  tagIds?: string[];
  timer?: ResponseTimer | null;
  /** Team desk parity (SA-10): flagged high by a person, and who has it open now. Absent = an older api. */
  priority?: Priority;
  viewers?: Viewer[];
  /** The shopper's rating of this conversation (Inbox CSAT); null = never asked. */
  csat?: ThreadCsat | null;
  /** INBOX: while the thread is with a person, since when and who took it over (`org_users._id`); `escalatedBy` null = the assistant handed it over. Absent = an older api, or a Messenger, Instagram or X thread. */
  escalatedAt?: string | null;
  escalatedBy?: string | null;
  /** AQ: what the shopper needs from the team, when the assistant handed the thread over. `at` is when. Cleared by a hand-back. */
  handOverNote?: { text: string; at: string | null } | null;
  /** OR: the shopper's order request (change address, cancel, refund) waiting for the team. Read with `readOrderRequest`; absent = an older api. */
  orderRequest?: unknown;
  messages: WaMessage[];
}

/** `GET /v1/meta/whatsapp/connection`, the parts the composer reads. */
export interface WaConnectionStatus {
  connected: boolean;
  phoneNumberId?: string;
  phoneNumber?: string;
}

const BASE = "/v1/meta/whatsapp/conversations";

/** Pages are read at different moments, so a row that moved can appear in two; each conversation is listed once (the first, newest, copy). */
function dedupe<T extends { threadId: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.threadId) ? false : (seen.add(r.threadId), true)));
}

/**
 * List the business's WhatsApp conversations (most recent first), a page at a time (Inbox phase 2: `fetchNextPage`).
 *
 * H2: the first page also carries `expiringCount` (conversations that will be deleted in the next 14 days, the number the
 * weekly email states) and `expiringFrom` (when the first goes). `expiringOnly` filters the list to those.
 * The key starts `["wa-conversations", business]` in every mode, so every existing invalidation still reaches it.
 * `data` is the FIRST page (the connection state and the banner count are read from it).
 */
export function useWaConversations(view: ListView = {}) {
  const { business } = useAuth();
  const options = waConversationsOptions(business?._id ?? "none", view);
  const key = options.queryKey;
  const query = useInfiniteQuery({
    ...options,
    enabled: Boolean(business?._id),
    refetchInterval: 30_000, // inbox stays roughly live
    // changing the chip or the search keeps the rows and the banner on screen until the other list arrives
    // ...but ONLY within one business: switching business must not show the previous business's list or banner
    placeholderData: (prev: InfiniteData<WaListPage, string | undefined> | undefined, prevQuery) => keepWithinBusiness(prev, prevQuery?.queryKey, business?._id ?? "none"),
  });
  const first = query.data?.pages[0];
  return {
    ...query,
    listKey: key,
    /** The first page: the connection state and the banner count. */
    data: first,
    conversations: dedupe(query.data?.pages.flatMap((p) => p.conversations) ?? []),
    expiringCount: first?.expiringCount ?? null,
    expiringFrom: first?.expiringFrom ?? null,
  };
}

/**
 * The business's storefront chats (Inbox phase 1), most recent first, a page at a time. Read-only, and NOT behind the WhatsApp
 * availability gate: a business whose WhatsApp is not on offer yet still reads its storefront chats. The key starts
 * `["storefront-chats", business]`. `enabled: false` (a search, which a visitor row can never match) fetches nothing.
 */
export function useStorefrontChats(view: ListView & { enabled?: boolean } = {}) {
  const { business } = useAuth();
  const query = useInfiniteQuery({
    ...storefrontChatsOptions(business?._id ?? "none", view),
    enabled: Boolean(business?._id) && view.enabled !== false,
    refetchInterval: 30_000,
    placeholderData: (prev: InfiniteData<StorefrontListPage, string | undefined> | undefined, prevQuery) => keepWithinBusiness(prev, prevQuery?.queryKey, business?._id ?? "none"),
  });
  return { ...query, chats: dedupe(query.data?.pages.flatMap((p) => p.conversations) ?? []) };
}

/** One storefront chat's transcript. */
export function useStorefrontThread(threadId: string | null) {
  const { business } = useAuth();
  return useQuery({
    queryKey: ["storefront-thread", business?._id ?? "none", threadId],
    queryFn: () => api.get<StorefrontThread>(`/v1/storefront-chats/${encodeURIComponent(threadId!)}`),
    enabled: Boolean(business?._id && threadId),
    // a visitor may still be talking: the open chat is re-read at the list's pace
    refetchInterval: 30_000,
  });
}

/** Load one thread's messages. */
export function useWaThread(threadId: string | null) {
  const { business } = useAuth();
  return useQuery({
    queryKey: ["wa-thread", business?._id ?? "none", threadId],
    queryFn: () => api.get<WaThread>(`${BASE}/${encodeURIComponent(threadId!)}`),
    enabled: Boolean(business?._id && threadId),
    // ✅WA T4: while a person holds the thread, the shopper's answers arrive
    //  without a reload (spec: every 5s). Any other open thread is re-read at
    //  the list's 30s (`threadPollInterval`), since the list's poll does not
    //  refresh this query.
    refetchInterval: (q) => threadPollInterval(q.state.data?.status),
  });
}

/** The business's WhatsApp connection, for "Replying as <number>". */
export function useWaConnection(enabled: boolean) {
  const { business } = useAuth();
  return useQuery({
    queryKey: ["wa-connection", business?._id ?? "none"],
    queryFn: () => api.get<WaConnectionStatus>("/v1/meta/whatsapp/connection"),
    enabled: enabled && Boolean(business?._id),
    staleTime: 5 * 60_000,
  });
}

/**
 * The connected Pages (`GET /v1/meta/dm/status`), for the Messenger / Instagram "Replying as" line. ★THE INTEGRATIONS PANEL'S KEY AND
 * RESPONSE, so one fetch serves both. A 404 (no channel released) or any failure leaves the data empty, and the line says the plain
 * "Replying on Messenger".
 */
export function useDmStatus(enabled: boolean) {
  const { business } = useAuth();
  return useQuery({
    ...dmStatusQuery,
    enabled: enabled && Boolean(business?._id),
  });
}

/**
 * The Template Studio's list, for the picker once the 24h window has closed.
 *
 * ★THE STUDIO PAGE'S OWN KEY AND RESPONSE, so an approval seen there is seen
 * here without a second fetch, and a refetch here refreshes that page.
 */
export function useWaStudioTemplates(enabled: boolean) {
  const { business } = useAuth();
  return useQuery({
    queryKey: ["wa-templates", business?._id ?? "none"],
    queryFn: () => api.get<{ templates: StudioTemplate[] }>("/v1/meta/whatsapp/studio/templates"),
    enabled: enabled && Boolean(business?._id),
    // ★Each thread opened remounts the composer (review R3); a refusal that
    //  says the list is stale refetches it explicitly (`refetchTemplates`).
    staleTime: 60_000,
  });
}

/**
 * ✅WA T4: send a reply from the Inbox (api#1528). The caller owns the
 * idempotency key: one per compose attempt, kept while the words are the same.
 */
export function useWaReply(threadId: string) {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useMutation({
    mutationFn: ({ payload, idempotencyKey }: { payload: ReplyPayload; idempotencyKey: string }) => {
      // a storefront chat takes text only, through its own mount
      // (never the WhatsApp mount for a storefront id: anything but text is refused here, before a request is made)
      if (isStorefrontThread(threadId) && payload.kind !== "text") throw new Error("A website chat takes text replies only.");
      const req = isStorefrontThread(threadId) ? storefrontReplyRequest(threadId, (payload as { text: string }).text, idempotencyKey) : replyRequest(threadId, payload, idempotencyKey);
      return api.post<ReplyResult & { delivery?: StorefrontDelivery }>(req.path, req.body);
    },
    // ★EVERY outcome re-reads the thread: a success to show the line, a repeat
    //  (`duplicate: true` carries no message) to show the first one, and a
    //  refusal because most of them are about the thread's state.
    onSettled: () => invalidateThread(qc, biz, threadId),
  });
}

/** The composer's product search: this business's active products (up to 10; no words = the newest). */
export function useInboxProducts(threadId: string, q: string, enabled: boolean) {
  const { business } = useAuth();
  return useQuery({
    queryKey: ["wa-products", business?._id ?? "none", threadId, q],
    queryFn: () => api.get<{ products: ProductHit[] }>(`${BASE}/${encodeURIComponent(threadId)}/products`, { q }),
    enabled: Boolean(business?._id && threadId && enabled),
    staleTime: 60_000,
  });
}

/**
 * OR: decide a shopper's order request. The api's `message` is the toast. ★SETTLED, NOT ONLY SUCCESS: a refusal usually means the request
 * changed (decided elsewhere), so the thread and the list are re-read either way.
 */
export function useWaOrderRequestDecision(threadId: string) {
  const qc = useQueryClient();
  const { business } = useAuth();
  return useMutation({
    mutationFn: ({ requestId, decision }: { requestId: string; decision: OrderRequestDecision }) =>
      api.post<OrderRequestDecisionResult>(`${BASE}/${encodeURIComponent(threadId)}/order-request/${encodeURIComponent(requestId)}`, { decision }),
    onSettled: () => invalidateThread(qc, business?._id ?? "none", threadId),
  });
}

/** Flag a thread for human handoff (sets it escalated). */
export function useWaHandoff() {
  const qc = useQueryClient();
  const { business } = useAuth();
  return useMutation({
    mutationFn: (threadId: string) => api.post(`${mountOf(threadId)}/handoff`),
    // ★Settled, as Resume (review R1): a 409 STATUS_CHANGED also re-reads.
    onSettled: (_r, _e, threadId) => invalidateThread(qc, business?._id ?? "none", threadId),
  });
}

/** Hand a thread back to the AI (clears escalated → active). Inverse of handoff. */
export function useWaResume() {
  const qc = useQueryClient();
  const { business } = useAuth();
  return useMutation({
    // ★WA T2 follow-up: the rendered `statusVersion` goes with it
    //  (`resumeBody`), so a Resume from a stale view is a 409, not a release.
    mutationFn: ({ threadId, thread }: { threadId: string; thread?: WaThread | StorefrontThread | null }) =>
      api.post(`${mountOf(threadId)}/resume`, isStorefrontThread(threadId) ? storefrontResumeBody(thread) : resumeBody(thread)),
    // ★SETTLED, NOT ONLY SUCCESS: after a stale-view 409 the pane must re-read
    //  the thread, or it keeps the old version and every click is the same 409.
    onSettled: (_r, _e, { threadId }) => invalidateThread(qc, business?._id ?? "none", threadId),
  });
}

// ── Inbox phase 2: Mark done, the customer panel, the priced buttons ─────────────────────────────────────────────

/** What the Inbox's priced buttons cost, in Peaks, from the live rate card (null = no price row: the button says so). */
export function useInboxPrices() {
  const { business } = useAuth();
  return useQuery({
    queryKey: ["inbox-prices", business?._id ?? "none"],
    queryFn: () => api.get<InboxPrices>(`${BASE.replace("/conversations", "")}/inbox-prices`),
    enabled: Boolean(business?._id),
    staleTime: 5 * 60_000,
  });
}

/**
 * The customer panel beside an open conversation. `after` is the orders cursor of a page a person asked for; the first page has none.
 * ★A WHATSAPP THREAD AND A STOREFRONT THREAD HAVE THEIR OWN MOUNTS (the storefront tree is not behind the WhatsApp availability gate).
 */
export function useCustomerPanel(threadId: string | null, after?: string) {
  const { business } = useAuth();
  const storefront = Boolean(threadId?.startsWith("storefront:"));
  return useQuery({
    queryKey: ["inbox-customer", business?._id ?? "none", threadId, after ?? ""],
    queryFn: () => {
      const path = storefront ? `/v1/storefront-chats/${encodeURIComponent(threadId!)}/customer` : `${BASE}/${encodeURIComponent(threadId!)}/customer`;
      return api.get<CustomerPanelData>(path, after ? { after } : undefined);
    },
    enabled: Boolean(business?._id && threadId),
    // the orders are read live from Shopify and not stored: a short stay in this browser, so reopening a conversation is quick and a refresh is current
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

/**
 * G1: an order action from a conversation (cancel, refund, change address, send a discount code). Each takes the idempotency key of the confirmed
 * dialog, so a double click or a retry writes once; on success the customer panel is read again, so the order shows its new state.
 */
/** The options of an order-action mutation, apart from the hook, so what happens when the answer arrives can be tested without a screen. */
export function orderActionMutationOptions<TBody, TRes>(
  qc: Pick<ReturnType<typeof useQueryClient>, "invalidateQueries">,
  biz: string,
  threadId: string,
  path: string,
  refreshPanel = true,
  onSuccessKept?: (r: TRes) => void,
) {
  return {
    // a website chat has its own mount (not behind the WhatsApp gate); the api serves the same actions on both
    mutationFn: (body: TBody) => api.post<TRes>(`${mountOf(threadId)}/${path}`, body),
    // ★OPTIONS-LEVEL, NOT `mutate(…, { onSuccess })`: react-query drops a per-call callback when the component has unmounted (the person opened another conversation), and an answer that is dropped is a code that was made and is lost
    onSuccess: (r: TRes) => {
      onSuccessKept?.(r);
      if (refreshPanel) void qc.invalidateQueries({ queryKey: ["inbox-customer", biz, threadId] });
    },
  };
}

function useOrderActionMutation<TBody, TRes>(threadId: string, path: string, refreshPanel = true, onSuccessKept?: (r: TRes) => void) {
  const qc = useQueryClient();
  const { business } = useAuth();
  return useMutation(orderActionMutationOptions<TBody, TRes>(qc, business?._id ?? "none", threadId, path, refreshPanel, onSuccessKept));
}

export interface RefundQuote {
  orderName: string;
  currency: string;
  plan: { amount: string; currency: string; maximum: string } | null;
  lines: Array<{ id: string; name: string; quantity: number; refundable: number; unitPrice: string | null }>;
}
export interface OrderActionReply {
  summary: string;
  duplicate?: boolean;
  orderName?: string;
  pending?: boolean;
  amount?: string;
  currency?: string;
}
export interface DiscountCodeReply {
  summary: string;
  code: string;
  text: string;
  endsAt: string;
}

// `onDone` is the options-level success callback: it still runs when the person has opened another conversation before Shopify answered (a `mutate()` callback would not)
export const useCancelOrder = (threadId: string, orderId: string, onDone?: (r: OrderActionReply) => void) =>
  useOrderActionMutation<{ notifyCustomer: boolean; idempotencyKey: string }, OrderActionReply>(threadId, `orders/${orderId}/cancel`, true, onDone);
export const useRefundQuote = (threadId: string, orderId: string) => useOrderActionMutation<{ request?: unknown }, RefundQuote>(threadId, `orders/${orderId}/refund-quote`, false);
export const useRefundOrder = (threadId: string, orderId: string, onDone?: (r: OrderActionReply) => void) =>
  useOrderActionMutation<{ request: unknown; notifyCustomer: boolean; idempotencyKey: string }, OrderActionReply>(threadId, `orders/${orderId}/refund`, true, onDone);
export const useChangeAddress = (threadId: string, orderId: string, onDone?: (r: OrderActionReply) => void) =>
  useOrderActionMutation<{ address: Record<string, string>; idempotencyKey: string }, OrderActionReply>(threadId, `orders/${orderId}/address`, true, onDone);
/** `onCode` runs when the code is made, even if the person has since opened another conversation (it is given the thread it was made for). */
export const useSendDiscountCode = (threadId: string, onCode?: (r: DiscountCodeReply) => void) =>
  useOrderActionMutation<{ kind: "percent" | "amount"; value: number; days: number; idempotencyKey: string }, DiscountCodeReply>(threadId, "customer/discount-code", false, onCode);

/** Mark a conversation Done, or Reopen it. `seenUpdatedAt` is the time the person's view was loaded: a message that arrived since is a refusal, not a hidden message. */
export function useMarkDone() {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useMutation({
    mutationFn: ({ threadId, done, seenUpdatedAt }: { threadId: string; done: boolean; seenUpdatedAt?: number }) => {
      const mount = threadId.startsWith("storefront:") ? `/v1/storefront-chats/${encodeURIComponent(threadId)}` : `${BASE}/${encodeURIComponent(threadId)}`;
      return api.post<{ done: boolean; resumed: boolean }>(`${mount}/${done ? "done" : "reopen"}`, done && seenUpdatedAt !== undefined ? { seenUpdatedAt } : undefined);
    },
    // ★SETTLED, NOT ONLY SUCCESS: a refusal because a message arrived must re-read the thread and the list
    // ★RETURNED, so the mutation stays pending until the re-reads land: the status control follows the server's answer, not the gap before it
    onSettled: (_r, _e, { threadId }) =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["wa-conversations", biz] }),
        qc.invalidateQueries({ queryKey: ["storefront-chats", biz] }),
        qc.invalidateQueries({ queryKey: ["wa-thread", biz, threadId] }),
        qc.invalidateQueries({ queryKey: ["storefront-thread", biz, threadId] }),
      ]),
  });
}

/** "Refresh summary": rewrite the customer's summary from the conversation. Priced; a deliberate press. */
export function useRefreshSummary(threadId: string) {
  const qc = useQueryClient();
  const { business } = useAuth();
  return useMutation({
    // a storefront chat's summary is the chat's own (POST /summary) and is read back with the thread
    mutationFn: () =>
      isStorefrontThread(threadId)
        ? api.post<{ summary: string | null; updatedAt?: string | null; chargedCredits: number }>(`${storefrontMount(threadId)}/summary`)
        : api.post<{ summary: string | null; chargedCredits: number }>(`${BASE}/${encodeURIComponent(threadId)}/customer/summary`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["inbox-customer", business?._id ?? "none", threadId] });
      if (isStorefrontThread(threadId)) void qc.invalidateQueries({ queryKey: ["storefront-thread", business?._id ?? "none", threadId] });
    },
  });
}

/** "Suggest a reply": an editable draft. A draft only: nothing is sent or stored. Priced; a deliberate press. */
export function useSuggestReply(threadId: string) {
  return useMutation({
    mutationFn: () => api.post<{ reply: string; rationale: string; chargedCredits: number }>(`${mountOf(threadId)}/suggest-reply`),
  });
}

/** "Delete this customer's data" (owner/admin): the api erases the customer's conversations, contact record and queued messages. */
export function useDeleteContactData() {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useMutation({
    mutationFn: (threadId: string) => api.delete<{ erased: boolean; residual?: number; held?: { deferred: number } }>(`${mountOf(threadId)}/contact-data`),
    onSuccess: (_r, threadId) => {
      void qc.invalidateQueries({ queryKey: ["wa-conversations", biz] });
      void qc.invalidateQueries({ queryKey: ["storefront-chats", biz] });
      qc.removeQueries({ queryKey: ["wa-thread", biz, threadId] });
      qc.removeQueries({ queryKey: ["storefront-thread", biz, threadId] });
      qc.removeQueries({ queryKey: ["inbox-customer", biz, threadId] });
    },
  });
}
