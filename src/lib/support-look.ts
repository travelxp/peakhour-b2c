/**
 * "See as merchant" (approved 2026-12-29): this tab is Peakhour support looking at a merchant's Dashboard, with the merchant's yes, for 15 minutes.
 *
 * ★THIS TAB ONLY. The look's token is in sessionStorage and goes out as a header; no cookie is ever sent with it, so a staff member who is also signed in here as themselves keeps
 *  their own session in their other tabs, and it can never answer for the merchant's.
 * ★THE SERVER DECIDES what may be read (peakhour-api middleware/supportLook.ts). What this file refuses, it refuses early so that a press does nothing at all.
 *
 * ★This file is in every page of the Dashboard, so it holds only what a tab needs to know that it is, or is not, looking. The rest loads during a look: lib/support-look-run.ts.
 *
 * `installSupportLook()` runs before the first request of the page (providers/auth-provider.tsx). In every other tab it does nothing.
 */
export const LOOK_KEY = "ph_support_look";
/** Not a secret and not a permission: it lets the coming-soon gate (middleware.ts) open /dashboard for staff who have no session of their own. */
export const LOOK_MARKER_COOKIE = "ph_look";
export const LOOK_ONLY_MESSAGE = "You can only look. Nothing was changed.";

export type LookEnded = "time" | "staff" | "merchant" | "ticket" | "access" | "unknown";
export interface LookInfo {
  orgId: string;
  businessName: string;
  ticketNumber: string | null;
  allowedByName: string | null;
  /** This browser's own clock when the look ends. */
  endsAt: number;
  /** This business uses LinkedIn, which is left out of everything shown: without a word of it an empty day would read as a fact. */
  linkedinLeftOut: boolean;
  /** Which pages open, as the server's own patterns (without /dashboard). */
  pages: RegExp[];
}
export type LookState = { phase: "off" } | { phase: "on"; info: LookInfo | null } | { phase: "over"; why: LookEnded; businessName?: string; back?: string };

export type Stored = { token: string; cms?: string } | { over: LookEnded; businessName?: string; back?: string };

const OFF: LookState = { phase: "off" };
let state: LookState = OFF;
/** What the tab carries while it looks. Shared with lib/support-look-run.ts only. */
export const held = { token: "", cms: "" };
const listeners = new Set<() => void>();
export const say = (next: LookState) => {
  state = next;
  for (const l of listeners) l();
};
export const lookState = (): LookState => state;
export const serverLookState = (): LookState => OFF;
export const subscribeLook = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const isLooking = (): boolean => state.phase !== "off";

function read(): Stored | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(LOOK_KEY) ?? "null") as Stored | null;
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

/** Whether support may open this address. While the list is not here yet: not yet. */
export function isLookPage(info: LookInfo | null, pathname: string): boolean {
  if (!info) return false;
  const inside = pathname.replace(/\/+$/, "").slice("/dashboard".length) || "/";
  return info.pages.some((p) => p.test(inside));
}

/**
 * ★AT ONCE, before the page's first request: from here on nothing leaves this tab except through `lookFetch`, also while the rest of the look (lib/support-look-run.ts) is still loading.
 * When that cannot load, every request fails, and none goes out as the person's own.
 */
export function installSupportLook(): void {
  if (typeof window === "undefined" || state.phase !== "off" || !/^\/dashboard(?:\/|$)/.test(location.pathname)) return;
  const stored = read();
  if (!stored) return;
  if ("over" in stored) state = { phase: "over", why: stored.over, businessName: stored.businessName, back: stored.back };
  else {
    held.token = stored.token;
    held.cms = stored.cms ?? "";
    state = { phase: "on", info: null };
  }

  const run = import("./support-look-run");
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => (await run).lookFetch(real, input, init);
  navigator.sendBeacon = () => true;
  const open = XMLHttpRequest.prototype.open as (...a: unknown[]) => void;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    if (String(args[0]).toUpperCase() !== "GET") {
      void run.then((m) => m.pressed(), () => undefined);
      throw new DOMException(LOOK_ONLY_MESSAGE, "NotAllowedError");
    }
    open.apply(this, args);
  } as typeof XMLHttpRequest.prototype.open;
  void run.then((m) => m.watchPresses(), () => undefined);
}

/** Test seam. */
export function resetSupportLook(next: LookState = OFF, token = ""): void {
  state = next;
  held.token = token;
}
