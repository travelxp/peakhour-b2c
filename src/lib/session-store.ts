/**
 * The session as a public page needs it (audit 2026-12-31: sign-in and react-query left the root layout, so a public page no
 * longer ships them). The header is the only public part that reads the session, so this is one /me answer with no react-query.
 *
 * ★ONE ANSWER, TWO READERS. The app's query cache writes every /me answer here and is seeded from here
 * (providers/query-provider.tsx), so moving between a public page and the app asks nothing twice.
 * ★The retry, reconnect and staleness rules are lib/auth-session's: change them there, not here.
 */
import {
  ME_STALE_MS,
  broadcastScopeChange,
  fetchMe,
  listenScopeChange,
  meRetryDelay,
  meShouldRetry,
  reconnectDelay,
} from "./auth-session";
import { logout as apiLogout, type MeResponse } from "./auth";
import { beginScopeChange, clearAllPlanStashes } from "./plan-stash";
import { isLooking } from "./support-look";

export interface SessionSnapshot {
  /** undefined: /me has not answered in this tab. null: it answered "signed out". */
  data: MeResponse | null | undefined;
  /** When `data` was read. */
  at: number;
  /** The last attempt failed for a reason that is not "signed out"; the last known answer is kept. */
  failed: boolean;
  loading: boolean;
}

export const EMPTY_SESSION: SessionSnapshot = { data: undefined, at: 0, failed: false, loading: false };

let snapshot = EMPTY_SESSION;
let generation = 0; // a sign-out or another tab's switch discards the answer still on its way
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let owners = 0; // mounted AuthProviders: each follows other tabs itself
let stopListening: (() => void) | undefined;
const subscribers = new Set<() => void>();
let readers = 0; // mounted headers that show the person
const forgetters = new Set<() => void>();

function set(next: SessionSnapshot): void {
  snapshot = next;
  subscribers.forEach((cb) => cb());
}

export const getSession = (): SessionSnapshot => snapshot;

/** An answer the app's query cache holds. */
export function writeSession(data: MeResponse | null, at: number): void {
  if (data === snapshot.data && at === snapshot.at && !snapshot.failed) return;
  clearTimeout(timer);
  generation++;
  failures = 0;
  set({ data, at, failed: false, loading: false });
}

async function load(): Promise<void> {
  clearTimeout(timer);
  const mine = ++generation;
  set({ ...snapshot, loading: true });
  for (let attempt = 0; ; attempt++) {
    try {
      const data = await fetchMe();
      if (mine !== generation) return;
      failures = 0;
      // As AuthProvider does: signed out means no unsaved plan edit stays for the next person in this tab.
      if (data === null) clearAllPlanStashes();
      set({ data, at: Date.now(), failed: false, loading: false });
      return;
    } catch (err) {
      if (mine !== generation) return;
      if (meShouldRetry(attempt, err)) {
        await new Promise((r) => setTimeout(r, meRetryDelay(attempt)));
        if (mine !== generation) return;
        continue;
      }
      set({ ...snapshot, failed: true, loading: false });
      if (readers) timer = setTimeout(() => void load(), reconnectDelay(++failures));
      return;
    }
  }
}

const stale = (): boolean => snapshot.failed || snapshot.data === undefined || Date.now() - snapshot.at > ME_STALE_MS;

/** Read /me if there is no fresh answer. */
export function ensureSession(): void {
  if (!snapshot.loading && stale()) void load();
}

export const retrySession = (): void => void load();

/** Drop the answer and everything the app cached under it. */
function forget(next: SessionSnapshot): void {
  clearTimeout(timer);
  generation++;
  forgetters.forEach((cb) => cb());
  set(next);
}

/**
 * ★Another tab switched business or signed out while no AuthProvider is mounted (this tab is on a public page): what the app
 * cached is under the old scope, so it goes. Without this, coming back to the dashboard showed the old business.
 */
export function followOtherTabs(): void {
  if (typeof window === "undefined" || stopListening) return;
  stopListening = listenScopeChange(() => {
    if (owners > 0) return;
    beginScopeChange();
    clearAllPlanStashes();
    forget(EMPTY_SESSION);
    if (readers) void load();
  });
}

export function ownSession(): () => void {
  owners++;
  return () => void owners--;
}

export function onSessionForgotten(cb: () => void): () => void {
  forgetters.add(cb);
  return () => void forgetters.delete(cb);
}

const onVisible = () => {
  if (document.visibilityState === "visible" && owners === 0) ensureSession();
};

export function subscribeSession(cb: () => void): () => void {
  followOtherTabs();
  subscribers.add(cb);
  return () => void subscribers.delete(cb);
}

/**
 * A mounted header that shows the person. ★Only these may cause a read: the legal pages' header subscribes too (it is the same
 * component) and shows nothing, so neither a tab coming back, another tab's switch nor a reconnect asks /me for it.
 */
export function wantSession(): () => void {
  if (!readers++) window.addEventListener("visibilitychange", onVisible);
  return () => {
    if (--readers) return;
    window.removeEventListener("visibilitychange", onVisible);
    clearTimeout(timer);
  };
}

/** Sign out from a public page. The same order as AuthProvider's logout. */
export async function endSession(): Promise<"signed-out" | "look-ended"> {
  // a look has no session to sign out of, and the staff member's own one in other tabs stays
  if (isLooking()) {
    await (await import("./support-look-run")).endLook();
    return "look-ended";
  }
  beginScopeChange();
  try {
    await apiLogout();
  } catch {
    // Best-effort: clear local state regardless
  }
  broadcastScopeChange();
  clearAllPlanStashes();
  forget({ data: null, at: Date.now(), failed: false, loading: false });
  return "signed-out";
}

/** Test seam. */
export function resetSessionStore(): void {
  clearTimeout(timer);
  generation++;
  failures = 0;
  owners = 0;
  readers = 0;
  if (typeof window !== "undefined") window.removeEventListener("visibilitychange", onVisible);
  stopListening?.();
  stopListening = undefined;
  subscribers.clear();
  snapshot = EMPTY_SESSION;
}
