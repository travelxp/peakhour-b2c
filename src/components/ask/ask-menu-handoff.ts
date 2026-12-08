/**
 * The row menu loads on demand. Until it does, a stand-in button shows. This keeps what a person did to the stand-in, so the real menu can carry it on:
 * a press opens the menu, a focus keeps focus. Only ONE press is remembered at a time (a press on another row replaces it), and it is dropped when it
 * goes stale: focus moved to something else, or it is old and nothing had focus.
 */
const STALE_MS = 1500;

let pressed: { id: string; at: number } | null = null;
let left: { id: string; focused: boolean; elsewhere: boolean } | null = null;

export function notePress(id: string, now = Date.now()) {
  pressed = { id, at: now };
}

/** Called as the stand-in goes away, while its DOM is still there. */
export function noteStandInLeaving(id: string, button: HTMLElement | null) {
  const active = typeof document === "undefined" ? null : document.activeElement;
  left = { id, focused: !!button && active === button, elsewhere: !!active && active !== document.body && active !== button };
}

export type Handoff = "open" | "focus" | "none";

/** What the real menu of row `id` should do as it mounts. Consumed once. */
export function takeHandoff(id: string, now = Date.now()): Handoff {
  const l = left?.id === id ? left : null;
  const p = pressed?.id === id ? pressed : null;
  if (l) left = null;
  if (p) pressed = null;
  if (!l) return "none";
  if (p && !l.elsewhere && (l.focused || now - p.at < STALE_MS)) return "open";
  return l.focused ? "focus" : "none";
}
