import type { Query, QueryClient } from "@tanstack/react-query";
import { beginScopeChange, clearAllPlanStashes } from "./plan-stash";
import { ApiError } from "./api";
import { getMe, type MeResponse } from "./auth";

/**
 * The session query. Its data is the /me payload, or `null` once the api has
 * answered "you are not signed in" -- a signed-out visitor is an ANSWER, not an
 * error. A query that errors means we could not find out (see classifyMeFailure).
 */
export const ME_KEY = ["me"] as const;

/** How long a /me answer is trusted before a remount or focus may refetch it. */
export const ME_STALE_MS = 5 * 60 * 1000;

export type MeFailure = "signed-out" | "unreachable";

/**
 * Only a real 401/403 from the api means "not signed in". The api client has
 * already tried /auth/refresh before a 401 reaches here. Everything else -- a
 * 5xx, a gateway timeout, a non-JSON error page, a CORS blip, going offline (a
 * bare TypeError from fetch), a missing base URL (status 0) -- says nothing
 * about the session, so it must not look like a logout.
 */
export function classifyMeFailure(err: unknown): MeFailure {
  if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
    return "signed-out";
  }
  return "unreachable";
}

/** In-query retries, before the query settles into its error state. */
export const ME_QUICK_RETRIES = 2;

/** 1s, 2s (capped at 4s): short, so the first screen is not "Loading..." for long. */
export function meRetryDelay(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 4000);
}

export function meShouldRetry(failureCount: number, err: unknown): boolean {
  return classifyMeFailure(err) === "unreachable" && failureCount < ME_QUICK_RETRIES;
}

/**
 * Delay before the Nth automatic reconnect attempt once the query is in its
 * error state: 5s, 10s, 20s, 40s, then 60s for as long as the api stays away.
 * `errorCount` is the number of consecutive failed settlements (1 = first).
 */
export function reconnectDelay(errorCount: number): number {
  const n = Math.max(1, errorCount);
  return Math.min(5000 * 2 ** (n - 1), 60_000);
}

/** react-query `refetchInterval` for the me query: only ticks while it is erroring. */
export function meRefetchInterval(query: Query<MeResponse | null>): number | false {
  return query.state.status === "error" ? reconnectDelay(query.state.errorUpdateCount) : false;
}

// ── Early start ────────────────────────────────────────────────────────────
// The QueryClient does not exist until React has rendered, so a /me request
// started at module evaluation cannot go through it. It is parked here and the
// query function consumes it once (a retry must really re-fetch).

const EARLY_MAX_AGE_MS = 10_000;
let early: { at: number; promise: Promise<MeResponse> } | null = null;

/** Start /me now. Browser only; idempotent; never throws or leaves an unhandled rejection. */
export function primeMe(): void {
  if (typeof window === "undefined" || early) return;
  const promise = getMe();
  promise.catch(() => {}); // the consumer reports the failure; this branch only silences it
  early = { at: Date.now(), promise };
}

function takeEarlyMe(): Promise<MeResponse> | null {
  const taken = early;
  early = null;
  if (!taken || Date.now() - taken.at > EARLY_MAX_AGE_MS) return null;
  return taken.promise;
}

/** Drop a primed request nobody will consume (providers/query-provider.tsx; also the tests). */
export function resetEarlyMe(): void {
  early = null;
}

/**
 * The me query function: the payload, `null` for a real signed-out answer,
 * and a throw for "could not find out".
 */
export async function fetchMe(): Promise<MeResponse | null> {
  try {
    return await (takeEarlyMe() ?? getMe());
  } catch (err) {
    if (classifyMeFailure(err) === "signed-out") return null;
    throw err;
  }
}

// ── Scope changes ──────────────────────────────────────────────────────────
// Switching org/business or logging out must drop every scoped cache, but NOT
// the me query: its observer is mounted in the provider and a removed query is
// not re-created until something re-renders it.

const notMe = (q: Query): boolean => q.queryKey[0] !== ME_KEY[0];

export function cancelScopedQueries(qc: QueryClient): Promise<void> {
  return qc.cancelQueries({ predicate: notMe });
}

export function removeScopedQueries(qc: QueryClient): void {
  qc.removeQueries({ predicate: notMe });
}

/** Reset every scoped query to its initial state AND refetch the ones a mounted component observes (a plain remove leaves a mounted observer showing the old business). */
export function resetScopedQueries(qc: QueryClient): Promise<void> {
  return qc.resetQueries({ predicate: notMe });
}

/**
 * What a tab does when ANOTHER tab switched org/business (review round 1): the same flow as its own switch (beginScopeChange so open plan pages stop sending/stashing,
 * cancel in-flight, clear stashes, re-read /me, clear stashes again, then RESET every scoped query so mounted observers refetch under the new business). Never re-broadcasts.
 */
export async function applyForeignScopeChange(
  qc: QueryClient,
  refetchMe: () => Promise<unknown>,
  /** Runs first: the provider resets its auto-resolve latch here, so a business the other tab pinned can be re-resolved. */
  onForeign?: () => void,
): Promise<void> {
  onForeign?.();
  beginScopeChange();
  await cancelScopedQueries(qc);
  clearAllPlanStashes();
  const fresh = (await refetchMe().catch(() => undefined)) as { data?: unknown } | undefined;
  clearAllPlanStashes();
  if (fresh && fresh.data === null) {
    // The other tab SIGNED OUT: nothing to refetch under any scope. Drop the scoped queries without refetching them (a refetch would only 401).
    removeScopedQueries(qc);
    return;
  }
  // review round 2: resetQueries alone does it all (cancel, back to initial state, refetch what a mounted observer holds). A prior removeQueries here
  // would orphan the very queries a component still observes.
  await resetScopedQueries(qc);
}

// ── Cross-tab scope change (A1-21) ─────────────────────────────────────────
// ★The business lives in the shared cookie/JWT, so a switch in tab A changes what tab B's NEXT request is scoped to while tab B still
// shows the old business name (`me` is trusted for minutes) and files the answers under keys that name no business. The switching tab
// therefore tells the others; each drops its scoped queries and refetches /me. The receiver never re-posts (no echo loop).

export const SCOPE_CHANNEL = "peakhour:scope-change";
const SCOPE_STORAGE_KEY = "peakhour:scope-change";

/** A random id per tab, so a tab can tell its own message from another's (the `storage` fallback never fires in the writer, BroadcastChannel never delivers to the poster, this is belt and braces). */
const TAB_ID = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random());

/** Tell the other tabs this one switched org or business. Best-effort: a browser with neither mechanism just keeps the old behaviour. */
export function broadcastScopeChange(): void {
  const msg = JSON.stringify({ tab: TAB_ID, at: Date.now() });
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(SCOPE_CHANNEL);
      ch.postMessage(msg);
      ch.close();
      return;
    }
    if (typeof localStorage !== "undefined") localStorage.setItem(SCOPE_STORAGE_KEY, msg); // fires `storage` in the OTHER tabs only
  } catch {
    /* private mode / quota: nothing to tell */
  }
}

/** Listen for another tab's switch; `onChange` runs for foreign messages only. Returns the unsubscribe. */
export function listenScopeChange(onChange: () => void): () => void {
  const foreign = (raw: unknown): boolean => {
    try {
      return JSON.parse(String(raw)).tab !== TAB_ID;
    } catch {
      return false;
    }
  };
  if (typeof BroadcastChannel !== "undefined") {
    const ch = new BroadcastChannel(SCOPE_CHANNEL);
    ch.onmessage = (e: MessageEvent) => {
      if (foreign(e.data)) onChange();
    };
    return () => ch.close();
  }
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === SCOPE_STORAGE_KEY && e.newValue && foreign(e.newValue)) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
