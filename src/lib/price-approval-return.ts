/**
 * Where this tab is with approving a new price. ★THE BUTTON APPROVES NOTHING: the payment provider's word to the api does. This only remembers that the person
 * came back from the provider, so the screen says it is waiting until the api says approved. Kept in sessionStorage: a redirect leaves the page.
 */
const KEY = "ph_price_approval";
/** After this the button comes back: a provider that never confirmed must not leave the person with no way to try again. */
export const RETURN_HOLDS_MS = 60 * 60_000;

interface Marker {
  id: string;
  at: number;
  returned: boolean;
}

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

function read(now: number): Marker | null {
  try {
    const m = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as Marker | null;
    return m && typeof m.id === "string" && now - m.at < RETURN_HOLDS_MS ? m : null;
  } catch {
    return null;
  }
}

function write(m: Marker | null): void {
  try {
    if (m) window.sessionStorage.setItem(KEY, JSON.stringify(m));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // no storage (private mode): the screen keeps showing what the api says
  }
  changed();
}

/** The provider's window is about to open. */
export const approvalStarted = (id: string, now = Date.now()) => write({ id, at: now, returned: false });

/** The window was closed without finishing. A finished one stays. */
export function approvalClosed(id: string, now = Date.now()): void {
  const m = read(now);
  if (m?.id === id && !m.returned) write(null);
}

/** The provider handed the person back, finished. */
export const approvalReturned = (id: string, now = Date.now()) => write({ id, at: now, returned: true });

/** A provider that redirects (?checkout=success): true when the checkout that just ended was a price approval. */
export function approvalReturnedByRedirect(now = Date.now()): boolean {
  const m = read(now);
  if (!m) return false;
  write({ ...m, at: now, returned: true });
  return true;
}

export const approvalDone = (id: string, now = Date.now()) => {
  if (read(now)?.id === id) write(null);
};

export const awaitingProvider = (id: string, now = Date.now()): boolean => {
  const m = read(now);
  return !!m && m.id === id && m.returned;
};

export function subscribeApproval(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
