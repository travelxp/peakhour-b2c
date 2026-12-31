/**
 * Reading /me for a public page's header (lib/session-store.ts holds the answer). ★Public pages only: the app reads it with
 * react-query, and importing this there costs every dashboard route the bytes.
 * ★The retry, reconnect and staleness rules are lib/auth-session's: change them there, not here.
 * ★A visitor with no session asks nothing (step 2 of the 2026-12-31 audit). The session cookies are httpOnly, so what says "there
 * may be one" is: the server having seen a cookie on this page request, a mark any tab of this site leaves once /me names a
 * person, a person already held here, or a support look. All are hints only; /me still gives the answer.
 */
import {
  ME_STALE_MS,
  broadcastScopeChange,
  fetchMe,
  meRetryDelay,
  meShouldRetry,
  reconnectDelay,
} from "./auth-session";
import { toast } from "sonner";
import { logout as apiLogout } from "./auth";
import { beginScopeChange, clearAllPlanStashes } from "./plan-stash";
import {
  SIGNED_IN_MARK,
  appOwnsSession,
  claimRead,
  followOtherTabs,
  forgetSession,
  getSession,
  markSignedIn,
  noteSessionLikely,
  onSessionHooks,
  readSuperseded,
  sessionLikely,
  setSession,
  subscribeSnapshot,
} from "./session-store";
import { isLooking } from "./support-look";

let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let readers = 0; // mounted headers that show the person

function marked(): boolean {
  try {
    return localStorage.getItem(SIGNED_IN_MARK) === "1";
  } catch {
    return false;
  }
}

/** False where the mark cannot be kept (private mode, blocked or full storage): another tab's sign-in cannot reach this one. */
function storageWorks(): boolean {
  try {
    const probe = `${SIGNED_IN_MARK}:probe`;
    localStorage.setItem(probe, "1");
    localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

const mayHaveSession = (): boolean => sessionLikely() || !!getSession().data || marked() || isLooking();

async function load(): Promise<void> {
  clearTimeout(timer);
  const mine = claimRead();
  setSession({ ...getSession(), loading: true });
  for (let attempt = 0; ; attempt++) {
    try {
      const data = await fetchMe();
      if (readSuperseded(mine)) return;
      failures = 0;
      // As AuthProvider does: signed out means no unsaved plan edit stays for the next person in this tab.
      if (data === null) clearAllPlanStashes();
      markSignedIn(data);
      setSession({ data, at: Date.now(), failed: false, loading: false });
      return;
    } catch (err) {
      if (readSuperseded(mine)) return;
      if (meShouldRetry(attempt, err)) {
        await new Promise((r) => setTimeout(r, meRetryDelay(attempt)));
        if (readSuperseded(mine)) return;
        continue;
      }
      setSession({ ...getSession(), failed: true, loading: false });
      if (readers) timer = setTimeout(() => void load(), reconnectDelay(++failures));
      return;
    }
  }
}

function stale(): boolean {
  const { data, at, failed } = getSession();
  return failed || data === undefined || Date.now() - at > ME_STALE_MS;
}

/** Read /me if there is no fresh answer and there may be a session (or `askAnyway`: nothing here can tell). */
export function ensureSession(askAnyway = false): void {
  if (!getSession().loading && stale() && (askAnyway || mayHaveSession())) void load();
}

export const retrySession = (): void => void load();

const onVisible = () => {
  // ★Without a working mark a tab coming back asks, as every tab did before: it may have been signed in elsewhere.
  if (document.visibilityState === "visible" && !appOwnsSession()) ensureSession(!storageWorks());
};

export function subscribeSession(cb: () => void): () => void {
  followOtherTabs();
  return subscribeSnapshot(cb);
}

/**
 * A mounted header that shows the person. ★Only these may cause a read: the legal pages' header subscribes too (it is the same
 * component) and shows nothing, so neither a tab coming back, another tab's switch nor a reconnect asks /me for it.
 */
export function wantSession(hinted: boolean): () => void {
  if (hinted) noteSessionLikely(true);
  if (!readers++) window.addEventListener("visibilitychange", onVisible);
  return () => {
    if (--readers) return;
    window.removeEventListener("visibilitychange", onVisible);
    clearTimeout(timer);
  };
}

let leaving: ReturnType<typeof signOut> | null = null;

/** Sign out from a public page. One at a time: a second press gets the first one's answer. */
export function endSession(): ReturnType<typeof signOut> {
  return (leaving ??= signOut().finally(() => (leaving = null)));
}

/** The same order as AuthProvider's logout. */
async function signOut(): Promise<"signed-out" | "look-ended" | "failed"> {
  // a look has no session to sign out of, and the staff member's own one in other tabs stays
  if (isLooking()) {
    await (await import("./support-look-run")).endLook();
    return "look-ended";
  }
  try {
    await apiLogout();
  } catch {
    // The cookie is still live, so nothing here may say "signed out" (review of #1223): the person stays shown, the hints stay,
    // and the answer is marked old so that the next check asks.
    setSession({ ...getSession(), at: 0 });
    toast.error("Couldn't sign out. Please try again.");
    return "failed";
  }
  beginScopeChange(); // only now: until the api confirms, an open page may still save or stash its edits
  broadcastScopeChange();
  clearAllPlanStashes();
  noteSessionLikely(false);
  markSignedIn(null);
  forgetSession({ data: null, at: Date.now(), failed: false, loading: false });
  return "signed-out";
}

onSessionHooks({
  superseded: () => {
    clearTimeout(timer);
    failures = 0;
  },
  otherTab: () => {
    if (readers && mayHaveSession()) void load();
  },
  reset: () => {
    clearTimeout(timer);
    failures = 0;
    readers = 0;
    if (typeof window !== "undefined") window.removeEventListener("visibilitychange", onVisible);
  },
});
