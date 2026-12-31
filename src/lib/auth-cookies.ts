/**
 * Auth-cookie name namespacing; mirrors peakhour-api `auth/site.ts` + `jwt.ts` (siteNamespace / nsCookie).
 *
 * Every preview site stores b2c session cookies on the shared `.peakhour.ai` parent domain, so without a namespace they
 * share one cookie slot and a browser signed in to two sites bounces between them.
 *
 * The rule, the same in peakhour-api, peakhour-cms and peakhour-b2c (they must agree, or one app writes a cookie the
 * others never read): production and local runs (VERCEL_ENV !== "preview") keep the bare names. On preview the prefix is
 * `feature-<n>_` when the site host is `feature-<n>.peakhour.ai`, and `dev_` for every other preview site (dev master,
 * staging). The api resolves the same name from the request's allowlisted Origin, or from its own feature-<n> branch
 * when no site is sent. VERCEL_ENV is set by Vercel on every deployment, so there is no setting to forget.
 *
 * Pure (process.env + string ops, the host passed in), so it is safe to import into the Edge middleware. The host is an
 * argument, never module state: the middleware passes the request host, client code passes `window.location.hostname`.
 *
 * Every b2c call to the api is made by the browser (credentials included), so the api sees this site's own Origin and
 * picks the same names; there is no server-to-server cookie forwarding to keep in step.
 */
const FEATURE_HOST = /^feature-(\d+)\.peakhour\.ai$/;

/** The namespace for a site host: "" (production/local), "dev", or "feature-<n>". */
export function cookieNamespace(host: string | null | undefined): string {
  if (process.env.VERCEL_ENV !== "preview") return "";
  const m = FEATURE_HOST.exec((host ?? "").trim().toLowerCase().split(":")[0] ?? "");
  return m ? `feature-${m[1]}` : "dev";
}

function nsCookie(host: string | null | undefined, base: string): string {
  const ns = cookieNamespace(host);
  return ns ? `${ns}_${base}` : base;
}

/** Resolved b2c access-token cookie name for the site `host` (ns-aware). */
export function b2cAccessCookieName(host: string | null | undefined): string {
  return nsCookie(host, "access_token");
}

/** Resolved b2c refresh-token cookie name for the site `host` (ns-aware). */
export function b2cRefreshCookieName(host: string | null | undefined): string {
  return nsCookie(host, "refresh_token");
}

/**
 * Whether the request carries a session cookie. ★A hint, never proof: the cookie may be expired, so it may only choose what to draw
 * first or whether to let the app's own guard decide; /v1/auth/me gives the answer.
 */
export function hasSessionCookie(host: string | null | undefined, get: (name: string) => string | undefined): boolean {
  return !!get(b2cAccessCookieName(host)) || !!get(b2cRefreshCookieName(host));
}

const PARENT = /(^|\.)peakhour\.ai$/;

/**
 * Whether the api's session cookies also reach this site's server, so that their absence on a page request means "no session".
 * True for one host (local runs) and for two hosts under peakhour.ai (the api sets the cookies on the parent domain). Anywhere
 * else (a local site on a deployed api, a preview's own domain) the server cannot tell, and the browser has to ask.
 *
 * ★THIS DEPENDS ON THE API'S APP_URL. peakhour-api gives the cookies a parent domain only when APP_URL is set (auth/jwt.ts,
 * deriveCookieOptions); without it they stay on the api's own host. An api deployment without APP_URL therefore makes signed-in
 * people look signed out on public pages until they open the app. Set on production, preview and development (2026-12-31).
 */
export function sessionCookiesReach(siteHost: string | null | undefined, apiUrl: string | undefined): boolean {
  const site = (siteHost ?? "").trim().toLowerCase().split(":")[0] ?? "";
  let api = "";
  try {
    api = new URL(apiUrl ?? "").hostname.toLowerCase();
  } catch {
    return false;
  }
  return !!site && (site === api || (PARENT.test(site) && PARENT.test(api)));
}
