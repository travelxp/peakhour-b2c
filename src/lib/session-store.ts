/**
 * The session as a public page needs it (audit 2026-12-31: sign-in and react-query left the root layout, so a public page no
 * longer ships them). The header is the only public part that reads the session, so this is one /me answer with no react-query.
 *
 * ★ONE ANSWER, TWO READERS. The app's query cache writes every /me answer here and is seeded from here
 * (providers/query-provider.tsx), so moving between a public page and the app asks nothing twice.
 * ★THIS HALF IS IN THE APP'S BUNDLE, so it holds only what both sides use. Reading /me for a public page is lib/session-read.ts,
 * which the app must not import: with it here, a dashboard route went over the bundle budget.
 */
import { listenScopeChange } from "./auth-session";
import type { MeResponse } from "./auth";
import { beginScopeChange, clearAllPlanStashes } from "./plan-stash";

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
let generation = 0;
let owners = 0; // mounted AuthProviders: each follows other tabs itself
let likely = false;
let stopListening: (() => void) | undefined;
const subscribers = new Set<() => void>();
const forgetters = new Set<() => void>();
const hooks = { superseded: new Set<() => void>(), otherTab: new Set<() => void>(), reset: new Set<() => void>() };

/** Not secret and not a credential: "someone was signed in on this site in this browser". */
export const SIGNED_IN_MARK = "peakhour:signed-in";

export function markSignedIn(data: MeResponse | null): void {
  try {
    if (data) localStorage.setItem(SIGNED_IN_MARK, "1");
    else localStorage.removeItem(SIGNED_IN_MARK);
  } catch {
    // private mode: the next page request's cookie still says it
  }
}

export const getSession = (): SessionSnapshot => snapshot;

export function setSession(next: SessionSnapshot): void {
  snapshot = next;
  subscribers.forEach((cb) => cb());
}

export function subscribeSnapshot(cb: () => void): () => void {
  subscribers.add(cb);
  return () => void subscribers.delete(cb);
}

/** A read claims a number; a later claim, an app answer or a sign-out discards it. */
export const claimRead = (): number => ++generation;
export const readSuperseded = (claim: number): boolean => claim !== generation;

function supersede(): void {
  generation++;
  hooks.superseded.forEach((cb) => cb());
}

/** Whether this tab has a reason of its own to think there is a session: the server saw a cookie, or a person was held here. */
export const sessionLikely = (): boolean => likely;
export function noteSessionLikely(value: boolean): void {
  likely = value;
}

export const appOwnsSession = (): boolean => owners > 0;

export function ownSession(): () => void {
  owners++;
  return () => void owners--;
}

/** An answer the app's query cache holds. */
export function writeSession(data: MeResponse | null, at: number): void {
  markSignedIn(data);
  if (data === snapshot.data && at === snapshot.at && !snapshot.failed) return;
  supersede();
  setSession({ data, at, failed: false, loading: false });
}

/** Drop the answer and everything the app cached under it. */
export function forgetSession(next: SessionSnapshot): void {
  supersede();
  forgetters.forEach((cb) => cb());
  setSession(next);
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
    // ★Read BEFORE the store is emptied, and kept: a person held here may be the only sign of a session (no cookie seen, no mark),
    // and the header would then offer "Sign in" for good, at once or on the next page that shows them (review of #1223).
    if (snapshot.data) likely = true;
    forgetSession(EMPTY_SESSION);
    hooks.otherTab.forEach((cb) => cb());
  });
}

export function onSessionForgotten(cb: () => void): () => void {
  forgetters.add(cb);
  return () => void forgetters.delete(cb);
}

/** For lib/session-read.ts, which this half must not import. */
export function onSessionHooks(mine: { superseded: () => void; otherTab: () => void; reset: () => void }): void {
  hooks.superseded.add(mine.superseded);
  hooks.otherTab.add(mine.otherTab);
  hooks.reset.add(mine.reset);
}

/** Test seam. */
export function resetSessionStore(): void {
  hooks.reset.forEach((cb) => cb());
  generation++;
  owners = 0;
  likely = false;
  stopListening?.();
  stopListening = undefined;
  subscribers.clear();
  snapshot = EMPTY_SESSION;
}
