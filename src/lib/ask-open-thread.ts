/**
 * Ask Peakhour: which conversation is open, so a hard refresh opens it again.
 *
 * The docked panel remembers its thread in sessionStorage, per user AND business. The full page keeps it in the address (`?thread=<id>`).
 * Pure helpers, no React: the components own when to call them. A remembered id is only a pointer: the api serves the messages, and a thread of
 * another business, a deleted one or a 404 is never reopened (the caller starts a fresh conversation, quietly).
 */

import type { UIMessage } from "ai";

const PREFIX = "ask-open-thread";
const keyOf = (userId: string, businessId: string) => `${PREFIX}:${userId}:${businessId}`;

/** What the helpers need from sessionStorage (a test passes a Map-backed one). */
export type ThreadStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The browser's sessionStorage, or null where it is unavailable (server render, blocked storage). */
export function sessionThreadStorage(): ThreadStorage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** A thread id as the app mints it (`ask-<uuid>`). Anything else in the address or storage is ignored. */
const THREAD_ID = /^ask-[A-Za-z0-9-]{8,80}$/;
export const isThreadId = (v: unknown): v is string => typeof v === "string" && THREAD_ID.test(v);

export function rememberOpenThread(storage: ThreadStorage | null, userId: string | undefined, businessId: string | undefined, threadId: string): void {
  if (!storage || !userId || !businessId) return;
  try {
    storage.setItem(keyOf(userId, businessId), threadId);
  } catch {
    // Storage full or blocked: the conversation just does not survive a refresh.
  }
}

/** The thread this user left open in this business, or null. Never another business's. */
export function recallOpenThread(storage: ThreadStorage | null, userId: string | undefined, businessId: string | undefined): string | null {
  if (!storage || !userId || !businessId) return null;
  try {
    const v = storage.getItem(keyOf(userId, businessId));
    return isThreadId(v) ? v : null;
  } catch {
    return null;
  }
}

export function forgetOpenThread(storage: ThreadStorage | null, userId: string | undefined, businessId: string | undefined): void {
  if (!storage || !userId || !businessId) return;
  try {
    storage.removeItem(keyOf(userId, businessId));
  } catch {
    // Nothing to do.
  }
}

/** The `thread` of a query string, if it is a thread id. */
export function threadFromSearch(search: string | URLSearchParams | null | undefined): string | null {
  const v = (typeof search === "string" ? new URLSearchParams(search) : search)?.get("thread");
  return isThreadId(v) ? v : null;
}

/** The full page's address for a thread. */
export const askPageUrl = (threadId: string | null): string => (threadId ? `/dashboard/ask?thread=${encodeURIComponent(threadId)}` : "/dashboard/ask");

/** Whether a fetched thread may be reopened: it must belong to the business that is open now. */
export function canReopen(detail: { businessId?: string | null } | null | undefined, businessId: string | undefined): boolean {
  return Boolean(detail && businessId && detail.businessId === businessId);
}

/** The thread read answered "not found" (deleted, or never saved because no question was sent). */
export const isThreadGone = (e: unknown): boolean => (e as { status?: number } | null)?.status === 404;

/** Whether a message has anything to draw: an assistant message that only holds step markers or empty text or reasoning (a reply that failed or was stopped before any text) has none. */
export function hasContent(m: UIMessage): boolean {
  return m.role !== "assistant" || (m.parts ?? []).some((p) => p.type !== "step-start" && !((p.type === "text" || p.type === "reasoning") && !(p as { text?: string }).text?.trim()));
}

/** A saved thread's messages as the chat reopens them: an empty trailing assistant reply is dropped, so the question stays last (and can be retried). */
export function restorableMessages(raw: unknown): UIMessage[] {
  const all = Array.isArray(raw) ? (raw as UIMessage[]) : [];
  let end = all.length;
  while (end > 0 && !hasContent(all[end - 1])) end--;
  return all.slice(0, end);
}
