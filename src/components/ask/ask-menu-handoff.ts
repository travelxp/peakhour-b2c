/**
 * The row menu loads on demand. Until it does, a stand-in button shows for each row. This keeps what a person did to a stand-in, so the real menu of that row can
 * carry it on: a press opens the menu, a focus keeps focus. Records are keyed by thread id and only a stand-in that was focused or pressed leaves one, so the
 * other rows (which all go in the same commit) never overwrite it. Only ONE press is remembered at a time (a press on another row replaces it).
 */
const FRESH_MS = 1500;
const STICKY_MS = 10_000;

let pressed: { id: string; at: number; sticky: boolean } | null = null;
const left = new Map<string, { focused: boolean; elsewhere: boolean; at: number }>();

/** A press on a stand-in. `sticky` (a retry after a failed load) stays valid until the load settles, however long that takes. */
export function notePress(id: string, opts: { sticky?: boolean; now?: number } = {}) {
  pressed = { id, at: opts.now ?? Date.now(), sticky: !!opts.sticky };
}

/** The load failed: a press waiting for it is over. */
export function clearPress(id: string) {
  if (pressed?.id === id) pressed = null;
}

/** Called as a stand-in goes away, while its DOM is still there. Leaves a record only if the stand-in was focused or pressed. */
export function noteStandInLeaving(id: string, button: HTMLElement | null, now = Date.now()) {
  const active = typeof document === "undefined" ? null : document.activeElement;
  const focused = !!button && active === button;
  if (!focused && pressed?.id !== id) return;
  left.set(id, { focused, elsewhere: !!active && active !== document.body && active !== button, at: now });
}

/** A new stand-in takes over from one that just went (the retry after a failed load): did the old one have focus? Consumed. */
export function takeFocusFromStandIn(id: string, now = Date.now()): boolean {
  const l = left.get(id);
  if (!l || now - l.at > FRESH_MS || !l.focused) return false;
  left.delete(id);
  return true;
}

/** The list that owned the stand-ins is gone: nothing it was holding may open a menu on a later visit. */
export function clearHandoffs() {
  pressed = null;
  left.clear();
}

export type Handoff = "open" | "focus" | "none";

/** What the real menu of row `id` should do as it mounts. Consumed once. */
export function takeHandoff(id: string, now = Date.now()): Handoff {
  const l = left.get(id);
  const p = pressed?.id === id ? pressed : null;
  left.delete(id);
  if (p) pressed = null;
  if (!l || now - l.at > FRESH_MS) return "none";
  // A retry press waits as long as the load takes (up to STICKY_MS), but only while its stand-in still has focus: <body> or anything else means the person moved on.
  if (p?.sticky) return l.focused && now - p.at < STICKY_MS ? "open" : l.focused ? "focus" : "none";
  if (p && !l.elsewhere && (l.focused || now - p.at < FRESH_MS)) return "open";
  return l.focused ? "focus" : "none";
}
