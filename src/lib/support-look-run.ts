/** The look itself (lib/support-look.ts says what a look is). ★Loaded only in a tab that is looking: no merchant's page carries it. */
import { LOOK_KEY as KEY, LOOK_MARKER_COOKIE, LOOK_ONLY_MESSAGE, held, lookState, say, type LookEnded, type Stored } from "./support-look";

const TOKEN_HEADER = "X-Support-Look";
const PAGE_HEADER = "X-Look-Page";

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
  const state = lookState();
  if (state.phase !== "on") return;
  const info = state.info;
  const cms = cmsAddress(held.cms);
  const over = { businessName: info?.businessName, back: cms && info ? `${cms}/orgs/${info.orgId}` : undefined };
  held.token = "";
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
  if (lookState().phase === "over") return refuse(401, "LOOK_ENDED", "This look is over.");
  if (method !== "GET" && !OWN_POST.has(path)) {
    pressed();
    return refuse(403, "LOOK_ONLY", LOOK_ONLY_MESSAGE);
  }

  const isMe = path === "/v1/auth/me";
  const headers = new Headers(init?.headers ?? request?.headers);
  headers.set(TOKEN_HEADER, held.token);
  headers.set(PAGE_HEADER, location.pathname);
  const res = await real(isMe ? `${url.origin}/v1/look/me` : url.href, { method, headers, credentials: "omit", cache: "no-store", signal: init?.signal ?? request?.signal ?? undefined });
  if (res.status === 401) {
    const body = (await res.clone().json().catch(() => null)) as { error?: { code?: string; details?: { why?: LookEnded } } } | null;
    if (body?.error?.code === "LOOK_ENDED") lookIsOver(body.error.details?.why ?? "unknown");
    return res;
  }
  if (!isMe || !res.ok) return res;
  const { data } = (await res.json()) as { data: MeAnswer };
  if (lookState().phase === "on")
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
export const pressed = (): void => {
  if (Date.now() - lastPress < 1500) onPress?.();
};

/** A press that does nothing says so, and a button that would leave the Dashboard stays. */
export function watchPresses(): void {
  for (const kind of ["pointerup", "keydown"] as const) window.addEventListener(kind, () => (lastPress = Date.now()), { capture: true, passive: true });

  // A button that would leave for the api or another site (connect an app, pay) stays where it is. Only some browsers have this; the api never lets such a page act for the merchant anyway.
  const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
  navigation?.addEventListener("navigate", (e) => {
    const to = (e as Event & { destination?: { url: string } }).destination?.url;
    if (!to || !e.cancelable) return;
    const origin = new URL(to).origin;
    const state = lookState();
    if (origin === location.origin || (state.phase === "over" && state.back?.startsWith(origin))) return;
    e.preventDefault();
    pressed();
  });
}
