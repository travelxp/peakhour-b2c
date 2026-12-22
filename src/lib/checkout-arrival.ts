/**
 * THE CHECKOUT RETURN RUNS ONCE PER SESSION, AND SURVIVES A RELOAD (billing page).
 * Stripe sends the buyer back to `?checkout=success&session_id=cs_...&addedBusiness=...`. The page keeps those params until the arrival (confirm, wait for the business, switch into it) has finished, so a reload
 * in the middle of the wait still arrives. Switching business remounts the page, and the new page sees the same params: a marker per session id, in the tab's sessionStorage, says what happened so far:
 *  - no marker                      -> run it (and mark it started);
 *  - started, and this page load is already running it (`inFlight`) -> a remount: do nothing, the running arrival cleans up;
 *  - started, but nothing is running it in this page load -> a reload during the wait: run it again;
 *  - done                           -> only clean the address bar.
 */
type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type ArrivalClaim = "run" | "skip" | "clean";

const KEY = "checkoutArrival:";

/** Session ids this page load is running an arrival for (module state: a reload empties it, a remount keeps it). */
const inFlight = new Set<string>();

export function claimArrival(storage: StorageLike | null, sessionId: string): ArrivalClaim {
  let marker: string | null = null;
  try {
    marker = storage?.getItem(KEY + sessionId) ?? null;
  } catch {
    marker = null;
  }
  if (marker === "done") return "clean";
  if (marker === "started" && inFlight.has(sessionId)) return "skip";
  // Storage blocked: the in-flight set alone still stops a remount in this page load.
  if (!storage && inFlight.has(sessionId)) return "skip";
  inFlight.add(sessionId);
  try {
    storage?.setItem(KEY + sessionId, "started");
  } catch {
    /* blocked storage: the in-flight set carries it */
  }
  return "run";
}

export function finishArrival(storage: StorageLike | null, sessionId: string): void {
  inFlight.delete(sessionId);
  try {
    storage?.setItem(KEY + sessionId, "done");
  } catch {
    /* nothing to do */
  }
}

/** For tests. */
export function resetArrivals(): void {
  inFlight.clear();
}
