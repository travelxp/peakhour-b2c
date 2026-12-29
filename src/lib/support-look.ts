/**
 * "See as merchant" (approved 2026-12-29): this tab is Peakhour support looking at a merchant's Dashboard, with the merchant's yes, for 15 minutes.
 *
 * ★THIS TAB ONLY. The look's token is in sessionStorage and goes out as a header; no cookie is ever sent with it, so a staff member who is also signed in here as themselves keeps
 *  their own session in their other tabs, and it can never answer for the merchant's.
 * ★THE SERVER DECIDES what may be read (peakhour-api middleware/supportLook.ts). What this file refuses, it refuses early so that a press does nothing at all.
 *
 * `installSupportLook()` runs before the first request of the page (providers/auth-provider.tsx). In every other tab it does nothing.
 */
const KEY = "ph_support_look";
/** Not a secret and not a permission: it lets the coming-soon gate (middleware.ts) open /dashboard for staff who have no session of their own. */
export const LOOK_MARKER_COOKIE = "ph_look";
const TOKEN_HEADER = "X-Support-Look";
const PAGE_HEADER = "X-Look-Page";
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

type Stored = { token: string; cms?: string } | { over: LookEnded; businessName?: string; back?: string };

const OFF: LookState = { phase: "off" };
let state: LookState = OFF;
let token = "";
let cms = "";
const listeners = new Set<() => void>();
const say = (next: LookState) => {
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
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Stored | null;
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

/** Only our own CMS is a way back: the address arrives in the link. */
export function cmsAddress(raw: string | null | undefined): string {
  try {
    const u = new URL(raw ?? "");
    const ours = u.protocol === "https:" && u.hostname.endsWith(".peakhour.ai");
    const local = process.env.NODE_ENV !== "production" && u.hostname === "localhost";
    return ours || local ? u.origin : "";
  } catch {
    return "";
  }
}

/** The tab has swapped its code for a token (app/(site)/look). The next page load is the look. */
export function keepLook(newToken: string, cmsOrigin: string): void {
  sessionStorage.setItem(KEY, JSON.stringify({ token: newToken, ...(cmsOrigin ? { cms: cmsOrigin } : {}) } satisfies Stored));
  document.cookie = `${LOOK_MARKER_COOKIE}=1; path=/dashboard; max-age=1200; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
}

/** The look is over, whoever ended it. ★The tab stays "over", also after a reload: it must never turn into the staff member's own Dashboard, or into an empty one. */
export function lookIsOver(why: LookEnded): void {
  if (state.phase !== "on") return;
  const info = state.info;
  const over = { businessName: info?.businessName, back: cms && info ? `${cms}/orgs/${info.orgId}` : undefined };
  token = "";
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ over: why, ...over } satisfies Stored));
  } catch {
    /* nothing to keep it in: the state in memory still holds */
  }
  say({ phase: "over", why, ...over });
}

export async function endLook(): Promise<void> {
  // the look's own fetch adds the token
  await fetch(`${apiUrl()}/v1/look/end`, { method: "POST" }).catch(() => undefined);
  lookIsOver("staff");
}

/** Reads an answer nobody needs to its end: a browser holds the connection until then, and it has few. */
const finish = (res: Response): Promise<unknown> => res.text().catch(() => "");

/** ★"Stop access" means at once: a tab left open asks for nothing by itself, so it asks whether it may still look (LookBar, every 10 seconds). A 401 ends it in `lookFetch`. */
export const checkLook = (): void => void fetch(`${apiUrl()}/v1/look/me`).then(finish, () => undefined);

/** Asks the server to put a page on the record before it is shown. */
export async function openLookPage(): Promise<"open" | "closed" | "failed"> {
  const res = await fetch(`${apiUrl()}/v1/look/page`, { method: "POST" }).catch(() => null);
  if (res) void finish(res);
  if (res?.ok) return "open";
  return res?.status === 403 ? "closed" : "failed";
}

/** Whether support may open this address. While the list is not here yet: not yet. */
export function isLookPage(info: LookInfo | null, pathname: string): boolean {
  if (!info) return false;
  const inside = pathname.replace(/\/+$/, "").slice("/dashboard".length) || "/";
  return info.pages.some((p) => p.test(inside));
}

const apiUrl = () => process.env.NEXT_PUBLIC_API_URL ?? "";
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const refuse = (status: number, code: string, message: string) => answer(status, { ok: false, error: { code, message } });
const OWN_POST = new Set(["/v1/look/end", "/v1/look/page"]);

interface MeAnswer {
  me: { business?: { name?: string } };
  look: { orgId: string; ticketNumber: string | null; allowedByName: string | null; secondsLeft: number; linkedinLeftOut: boolean; pages: Array<{ path: string }> };
}

/** Exported for tests: what one request of this tab becomes. */
export async function lookFetch(real: typeof fetch, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = input instanceof Request ? input : null;
  const url = new URL(request ? request.url : String(input), location.href);
  const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
  const base = apiUrl();
  const toApi = !!base && url.origin === new URL(base, location.href).origin;
  const path = url.pathname;

  if (!toApi) {
    // The Dashboard's own pages load as always. Nothing is sent anywhere else (an upload goes straight to storage).
    if (url.origin === location.origin || method === "GET" || method === "HEAD") return real(input, init);
    pressed();
    return refuse(403, "LOOK_ONLY", LOOK_ONLY_MESSAGE);
  }
  if (state.phase === "over") return refuse(401, "LOOK_ENDED", "This look is over.");
  if (method !== "GET" && !OWN_POST.has(path)) {
    pressed();
    return refuse(403, "LOOK_ONLY", LOOK_ONLY_MESSAGE);
  }

  const isMe = path === "/v1/auth/me";
  const headers = new Headers(init?.headers ?? request?.headers);
  headers.set(TOKEN_HEADER, token);
  headers.set(PAGE_HEADER, location.pathname);
  const res = await real(isMe ? `${url.origin}/v1/look/me` : url.href, { method, headers, credentials: "omit", cache: "no-store", signal: init?.signal ?? request?.signal ?? undefined });
  if (res.status === 401) {
    const body = (await res.clone().json().catch(() => null)) as { error?: { code?: string; details?: { why?: LookEnded } } } | null;
    if (body?.error?.code === "LOOK_ENDED") lookIsOver(body.error.details?.why ?? "unknown");
    return res;
  }
  if (!isMe || !res.ok) return res;
  const { data } = (await res.json()) as { data: MeAnswer };
  if (state.phase === "on")
    say({
      phase: "on",
      info: {
        orgId: data.look.orgId,
        businessName: data.me.business?.name ?? "This business",
        ticketNumber: data.look.ticketNumber,
        allowedByName: data.look.allowedByName,
        linkedinLeftOut: data.look.linkedinLeftOut !== false,
        endsAt: Date.now() + data.look.secondsLeft * 1000,
        pages: data.look.pages.map((p) => new RegExp(p.path)),
      },
    });
  return answer(200, { ok: true, data: data.me });
}

/** Tells the person their press did nothing, but only when it was a press: a page also sends small things by itself. */
let lastPress = 0;
let onPress: (() => void) | null = null;
export const onLookPress = (fn: (() => void) | null): void => {
  onPress = fn;
};
const pressed = () => {
  if (Date.now() - lastPress < 1500) onPress?.();
};

export function installSupportLook(): void {
  if (typeof window === "undefined" || state.phase !== "off" || !/^\/dashboard(?:\/|$)/.test(location.pathname)) return;
  const stored = read();
  if (!stored) return;
  if ("over" in stored) state = { phase: "over", why: stored.over, businessName: stored.businessName, back: stored.back };
  else {
    token = stored.token;
    cms = cmsAddress(stored.cms);
    state = { phase: "on", info: null };
  }

  const real = window.fetch.bind(window);
  window.fetch = (input, init) => lookFetch(real, input, init);
  navigator.sendBeacon = () => true;
  const open = XMLHttpRequest.prototype.open as (...a: unknown[]) => void;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    if (String(args[0]).toUpperCase() !== "GET") {
      pressed();
      throw new DOMException(LOOK_ONLY_MESSAGE, "NotAllowedError");
    }
    open.apply(this, args);
  } as typeof XMLHttpRequest.prototype.open;
  for (const kind of ["pointerup", "keydown"] as const) window.addEventListener(kind, () => (lastPress = Date.now()), { capture: true, passive: true });

  // A button that would leave for the api or another site (connect an app, pay) stays where it is. Only some browsers have this; the api never lets such a page act for the merchant anyway.
  const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
  navigation?.addEventListener("navigate", (e) => {
    const to = (e as Event & { destination?: { url: string } }).destination?.url;
    if (!to || !e.cancelable) return;
    const origin = new URL(to).origin;
    if (origin === location.origin || (state.phase === "over" && state.back?.startsWith(origin))) return;
    e.preventDefault();
    pressed();
  });
}

/** Test seam. */
export function resetSupportLook(next: LookState = OFF, newToken = ""): void {
  state = next;
  token = newToken;
}
