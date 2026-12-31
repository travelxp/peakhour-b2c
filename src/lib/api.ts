import { recordFailedRequest } from "@/lib/last-error";

/**
 * Paths where a 401 must NOT trigger the auto-refresh retry.
 *
 * `/auth/refresh` is the obvious one — retrying it would recurse.
 *
 * ⚠️★★`/auth/test-login` is the subtler one. A 401 there means WRONG PASSWORD,
 * never "your access token expired" — so refreshing and replaying it is
 * meaningless, and it is worse than meaningless: the API counts failed attempts
 * against the credential and locks it at ten. With any still-valid session
 * cookie present `tryRefresh()` succeeds, so each typo silently burned TWO
 * attempts and five mistypes locked a reviewer's credential mid-certification.
 */
function skipsAuthRetry(path: string): boolean {
  return path.includes("/auth/refresh") || path.includes("/auth/test-login");
}

/** The api's refusal of a write from a viewer session (`viewerReadOnly`). Matched on its opening words so a copy change to the tail does not break the retry. */
export function isViewerRefusal(message: string | undefined): boolean {
  return typeof message === "string" && message.startsWith("Viewers can't make changes");
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

/** Exported for cases where a raw URL is needed (e.g., OAuth redirects) */
export const API_BASE_URL = API_URL;

type FetchOptions = RequestInit & {
  params?: Record<string, string>;
};

let csrfToken: string | null = null;
let csrfFetchPromise: Promise<string | null> | null = null;
/**
 * ★`off` while a sign-out is out (lib/sign-out.ts): a renewal answered after the api cleared the cookies would set a live session
 * again behind the sign-in screen (review of #1224). `pending` is the renewal now in flight, which the sign-out waits for.
 */
export const renewal: { off?: boolean; pending: Promise<boolean> | null } = { pending: null };

/**
 * Fetch a CSRF token from the server (cached, with dedup guard). Exported so
 * non-ApiClient callers — e.g. the Ask Peakhour `useChat` transport, which POSTs
 * directly to /v1/ask and must set `X-CSRF-Token` itself — reuse the same cache.
 */
export async function getCsrfToken(): Promise<string | null> {
  if (csrfToken) return csrfToken;

  // Deduplicate concurrent fetches
  if (!csrfFetchPromise) {
    csrfFetchPromise = (async () => {
      try {
        const res = await fetch(`${API_URL}/v1/auth/csrf/token`, {
          credentials: "include",
        });
        const json = await res.json();
        if (json.ok && json.data?.csrf_token) {
          csrfToken = json.data.csrf_token;
          return csrfToken;
        }
      } catch {
        // CSRF token fetch is best-effort
      }
      return null;
    })();
  }

  try {
    return await csrfFetchPromise;
  } finally {
    csrfFetchPromise = null;
  }
}

/**
 * A fresh key for ONE click on a paid action (owner, 2026-11-04: one action, one charge). Send it as `Idempotency-Key`;
 * the api turns it into the charge id, so a double click or a retry of that click is charged once. Make a new one per
 * click, never per page: two deliberate runs are two actions.
 */
export function newActionKey(): Record<string, string> {
  return { "Idempotency-Key": `click-${typeof globalThis.crypto?.randomUUID === "function" ? globalThis.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`}` };
}

/**
 * Sends made inside `whileKeepalive` ask the browser to finish them even when the page is going away (`fetch` keepalive). Used by a reply that was waiting out its Undo window when the tab closes.
 * A counter, not a flag, so two sends in flight never switch each other off.
 */
let keepaliveDepth = 0;
export async function whileKeepalive<T>(fn: () => Promise<T>): Promise<T> {
  keepaliveDepth++;
  try {
    return await fn();
  } finally {
    keepaliveDepth--;
  }
}

/** Clear the cached CSRF token (e.g. after a CSRF rejection). */
export function clearCsrfToken(): void {
  csrfToken = null;
}

/**
 * Remove any CSRF header a caller supplied, in whatever casing.
 *
 * WARN `headers` IS A PLAIN OBJECT AND THE MERGE INTO IT IS CASE-SENSITIVE,
 * so `x-csrf-token` and `X-CSRF-Token` are two keys -- and `fetch` joins
 * duplicate header names with a comma rather than picking one. Setting ours
 * without clearing theirs sends `x-csrf-token: forged, real`.
 */
function stripCsrfHeader(headers: Record<string, string>): void {
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === "x-csrf-token") delete headers[key];
  }
}

/** A fetch that never reached the server (offline, DNS, CORS) is a failed request too: noted for "Report this", then rethrown unchanged. */
/** A request the caller itself cancelled (its signal aborted, or its own timeout fired) is a choice, not a failure: nothing is noted for "Report this". */
function isCallerAbort(e: unknown, signal?: AbortSignal | null): boolean {
  return !!signal?.aborted || (e instanceof DOMException && (e.name === "AbortError" || e.name === "TimeoutError"));
}

async function fetchRecorded(path: string, doFetch: () => Promise<Response>, signal?: AbortSignal | null): Promise<Response> {
  try {
    return await doFetch();
  } catch (e) {
    if (isCallerAbort(e, signal)) throw e;
    recordFailedRequest({ path, status: 0, message: "Couldn't reach the server" });
    throw e;
  }
}

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async request<T>(path: string, options: FetchOptions = {}): Promise<T> {
    if (!this.baseUrl) {
      throw new ApiError(
        "CONFIG_ERROR",
        "NEXT_PUBLIC_API_URL is not configured",
        0
      );
    }

    const { params, ...fetchOptions } = options;

    let url = `${this.baseUrl}${path}`;
    if (params) {
      const searchParams = new URLSearchParams(params);
      url += `?${searchParams.toString()}`;
    }

    const method = (fetchOptions.method || "GET").toUpperCase();
    const headers: Record<string, string> = {};

    // Only set Content-Type when there's a body
    if (fetchOptions.body) {
      headers["Content-Type"] = "application/json";
    }

    // Merge any caller-provided headers
    if (fetchOptions.headers) {
      const h = fetchOptions.headers;
      if (h instanceof Headers) {
        h.forEach((v, k) => { headers[k] = v; });
      } else if (Array.isArray(h)) {
        h.forEach(([k, v]) => { headers[k] = v; });
      } else {
        Object.assign(headers, h);
      }
    }

    // Add CSRF token for state-changing requests
    if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
      // WARN STRIPPED UNCONDITIONALLY, NOT ONLY WHEN WE HOLD A TOKEN (review
      // round 2). Round 1 put this inside `if (token)` -- and `getCsrfToken`
      // is best-effort and answers null on any failure, so on exactly that
      // path a caller forged `x-csrf-token` survived into the request. That
      // is the ONE path where nothing of ours would have overwritten it, and
      // it is the path the guard skipped.
      //
      // STAR A CALLER NEVER SUPPLIES THIS HEADER, in any casing, whatever we
      // hold. That is the guarantee which justified the `headers` parameter,
      // and it cannot be conditional on our own success.
      stripCsrfHeader(headers);
      const token = await getCsrfToken();
      if (token) {
        headers["X-CSRF-Token"] = token;
      }
    }

    const res = await fetchRecorded(path, () =>
      fetch(url, {
        credentials: "include",
        ...fetchOptions,
        ...(keepaliveDepth > 0 ? { keepalive: true } : {}),
        headers,
      }),
      fetchOptions.signal,
    );

    let json: Record<string, unknown>;
    try {
      json = await res.json();
    } catch (e) {
      // Cancelled while the body was still arriving: the caller's own doing, not a bad answer from the server.
      if (isCallerAbort(e, fetchOptions.signal)) throw e;
      recordFailedRequest({ path, status: res.status, message: `Server returned non-JSON response (${res.status})` });
      throw new ApiError(
        "PARSE_ERROR",
        `Server returned non-JSON response (${res.status})`,
        res.status
      );
    }

    if (!res.ok || !json.ok) {
      const error =
        (json.error as { code?: string; message?: string; details?: unknown }) || {
          message: "Request failed",
        };

      // A retry SUPERSEDES the first response. When one happens and still
      // fails, the error we throw must describe the RETRY — otherwise the
      // request id we hand the user points at a log showing only the CSRF
      // rejection or the 401, not the failure they actually hit.
      let finalRes = res;
      let finalJson = json;

      // If CSRF token was rejected, clear cache and retry once
      if (
        (error.code === "CSRF_INVALID" || error.code === "CSRF_MISSING") &&
        method !== "GET"
      ) {
        clearCsrfToken();
        const retryToken = await getCsrfToken();
        if (retryToken) {
          // STAR NO STRIP HERE, AND THAT IS DELIBERATE (review round 2).
          // `stripCsrfHeader` above runs for every non-GET request before
          // the first attempt, so anything reaching this retry has already
          // had a caller CSRF header removed. A second strip could never
          // fire, and a guard that cannot fire is worse than none: it reads
          // as protection and mutation-tests as INERT. The invariant it
          // would restate is named here instead.
          headers["X-CSRF-Token"] = retryToken;
          const retryRes = await fetch(url, {
            credentials: "include",
            ...fetchOptions,
            headers,
          });
          try {
            const retryJson = (await retryRes.json()) as Record<string, unknown>;
            if (retryRes.ok && retryJson.ok) {
              return retryJson.data as T;
            }
            finalRes = retryRes;
            finalJson = retryJson;
          } catch {
            // Non-JSON on the retry — keep the ORIGINAL server error.
            // Letting the SyntaxError escape here would discard the only
            // useful diagnosis.
          }
        }
      }

      // Auto-refresh on 401: call /auth/refresh to renew access_token, then retry once
      if (finalRes.status === 401 && !skipsAuthRetry(path)) {
        const refreshed = await this.tryRefresh();
        if (refreshed) {
          // Retry the original request with fresh access_token cookie
          const retryRes = await fetch(url, {
            credentials: "include",
            ...fetchOptions,
            headers,
          });
          try {
            const retryJson = (await retryRes.json()) as Record<string, unknown>;
            if (retryRes.ok && retryJson.ok) {
              return retryJson.data as T;
            }
            finalRes = retryRes;
            finalJson = retryJson;
          } catch {
            // Keep whatever we had — see above.
          }
        }
      }

      // FX-ROLES (L3): the api's "viewers are read-only" refusal reads the role in the SESSION TOKEN. A member promoted to editor since
      // sign-in still carries the viewer token until it renews, so their first write is refused by a stale token. Renew once and replay it.
      // Only that refusal, only a write, only once; a member who really is a viewer gets the same 403 back from the replay.
      if (
        finalRes.status === 403 &&
        method !== "GET" &&
        !skipsAuthRetry(path) &&
        isViewerRefusal((finalJson.error as { message?: string } | undefined)?.message)
      ) {
        const refreshed = await this.tryRefresh();
        if (refreshed) {
          const retryRes = await fetch(url, {
            credentials: "include",
            ...fetchOptions,
            headers,
          });
          try {
            const retryJson = (await retryRes.json()) as Record<string, unknown>;
            if (retryRes.ok && retryJson.ok) {
              return retryJson.data as T;
            }
            finalRes = retryRes;
            finalJson = retryJson;
          } catch {
            // Keep whatever we had.
          }
        }
      }

      const errorEnvelope =
        (finalJson.error as {
          code?: string;
          message?: string;
          details?: unknown;
        }) || error;

      recordFailedRequest({
        path,
        status: finalRes.status,
        message: errorEnvelope.message || "Request failed",
        requestId: requestIdOf(finalJson),
      });
      throw new ApiError(
        errorEnvelope.code || "UNKNOWN",
        errorEnvelope.message || "Request failed",
        finalRes.status,
        requestIdOf(finalJson),
        errorEnvelope.details,
        retryAfterOf(finalRes)
      );
    }

    return json.data as T;
  }

  /**
   * Attempt to refresh the access_token using the refresh_token cookie. Deduped.
   *
   * Resolves true when refreshed, false when the refresh ENDPOINT ANSWERED 401/403
   * (the session really is over: callers keep the original 401). Any other outcome
   * -- network failure, timeout, 5xx, 429, status 0 -- says nothing about the
   * session, so it THROWS an ApiError whose status is not 401/403 (0 for a
   * transport failure, else the HTTP status). Rethrowing the original 401 there
   * made a flaky connection on an expired 15-minute token look like a logout.
   */
  private async tryRefresh(): Promise<boolean> {
    if (!renewal.pending) {
      renewal.pending = (async () => {
        try {
          let res: Response;
          try {
            // A sign-out is out: fail as an unreachable renewal does. ★Not "false", which reads as "the session is over".
            // ★`await` first: a throw before any await runs the `finally` below before `pending` is assigned, and it would stick.
            if (renewal.off) throw await 0;
            res = await fetch(`${this.baseUrl}/v1/auth/refresh`, {
              method: "POST",
              credentials: "include",
              headers: { "Content-Type": "application/json" },
            });
          } catch {
            throw new ApiError("REFRESH_UNAVAILABLE", "Could not reach the server to renew the session", 0);
          }
          if (res.ok) return true;
          if (res.status === 401 || res.status === 403) return false;
          throw new ApiError("REFRESH_UNAVAILABLE", `Session renewal failed (${res.status})`, res.status);
        } finally {
          renewal.pending = null;
        }
      })();
    }
    return renewal.pending;
  }

  get<T>(path: string, params?: Record<string, string>) {
    return this.request<T>(path, { method: "GET", params });
  }

  /**
   * GET that also returns the response envelope's `meta` (pagination etc.).
   * Mirrors request()'s 401-refresh + error handling and throws ApiError,
   * unlike a raw fetch — so list views keep auto-refresh + typed errors.
   */
  async getWithMeta<T>(
    path: string,
    params?: Record<string, string>,
  ): Promise<{ data: T; meta: Record<string, unknown> }> {
    if (!this.baseUrl) {
      throw new ApiError("CONFIG_ERROR", "NEXT_PUBLIC_API_URL is not configured", 0);
    }
    let url = `${this.baseUrl}${path}`;
    if (params) url += `?${new URLSearchParams(params).toString()}`;
    const doFetch = () => fetch(url, { credentials: "include" });

    let res = await doFetch();
    if (res.status === 401 && !skipsAuthRetry(path)) {
      const refreshed = await this.tryRefresh();
      if (refreshed) res = await doFetch();
    }

    let json: Record<string, unknown>;
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      throw new ApiError("PARSE_ERROR", `Server returned non-JSON response (${res.status})`, res.status);
    }
    if (!res.ok || !json.ok) {
      const error =
        (json.error as { code?: string; message?: string; details?: unknown }) || {
          message: "Request failed",
        };
      throw new ApiError(
        error.code || "UNKNOWN",
        error.message || "Request failed",
        res.status,
        requestIdOf(json),
        error.details
      );
    }
    return { data: json.data as T, meta: (json.meta as Record<string, unknown>) ?? {} };
  }

  /**
   * POST JSON.
   *
   * ★`headers` IS OPTIONAL AND IS NOT A GENERAL ESCAPE HATCH. It exists for
   * `x-peaks-quote` (P-10): a signed receipt of the price a merchant was shown,
   * which has to travel WITH the act it prices and cannot go in the body —
   * every quoted route's body is its own shape, and a price field inside it
   * would be a number the client could edit.
   *
   * ⏸ORDERING, STATED PRECISELY BECAUSE "it merges" is not precise enough:
   * `request` applies caller headers OVER the content type and then sets the
   * CSRF token, so CSRF cannot be overridden from here — in ANY casing,
   * which review round 1 found was true of only one — and the content type
   * can. Neither matters for a quote receipt; both would matter to whoever
   * reaches for this next.
   */
  post<T>(path: string, body?: unknown, headers?: Record<string, string>, signal?: AbortSignal) {
    return this.request<T>(path, {
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
      ...(headers ? { headers } : {}),
      ...(signal ? { signal } : {}),
    });
  }

  put<T>(path: string, body?: unknown, options?: { signal?: AbortSignal }) {
    return this.request<T>(path, {
      method: "PUT",
      body: body ? JSON.stringify(body) : undefined,
      ...(options?.signal ? { signal: options.signal } : {}),
    });
  }

  patch<T>(path: string, body?: unknown) {
    return this.request<T>(path, {
      method: "PATCH",
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  delete<T>(path: string) {
    return this.request<T>(path, { method: "DELETE" });
  }

  /**
   * POST multipart/form-data (file uploads). Unlike post(), this does NOT
   * set Content-Type — the browser sets the multipart boundary itself.
   * Handles CSRF + a single 401-refresh retry like request().
   */
  async postForm<T>(path: string, form: FormData): Promise<T> {
    if (!this.baseUrl) {
      throw new ApiError("CONFIG_ERROR", "NEXT_PUBLIC_API_URL is not configured", 0);
    }
    const headers: Record<string, string> = {};
    const token = await getCsrfToken();
    if (token) headers["X-CSRF-Token"] = token;

    const doFetch = () =>
      fetch(`${this.baseUrl}${path}`, {
        method: "POST",
        credentials: "include",
        headers,
        body: form,
      });

    let res = await doFetch();
    if (res.status === 401 && !skipsAuthRetry(path)) {
      const refreshed = await this.tryRefresh();
      if (refreshed) res = await doFetch();
    }

    let json: Record<string, unknown>;
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      throw new ApiError("PARSE_ERROR", `Server returned non-JSON response (${res.status})`, res.status);
    }
    if (!res.ok || !json.ok) {
      const error =
        (json.error as { code?: string; message?: string; details?: unknown }) || {
          message: "Upload failed",
        };
      throw new ApiError(
        error.code || "UNKNOWN",
        error.message || "Upload failed",
        res.status,
        requestIdOf(json),
        error.details
      );
    }
    return json.data as T;
  }

  /**
   * POST that returns a raw Response for SSE streaming.
   * Handles CSRF + credentials like other methods, but
   * does NOT parse JSON — caller reads the stream.
   */
  async streamPost(path: string, body?: unknown, callerHeaders?: Record<string, string>): Promise<Response> {
    const method = "POST";
    const headers: Record<string, string> = { ...(callerHeaders ?? {}) };
    if (body) headers["Content-Type"] = "application/json";

    const token = await getCsrfToken();
    stripCsrfHeader(headers); // a caller header can never stand in for the real token, in any casing
    if (token) headers["X-CSRF-Token"] = token;

    const fetchOpts: RequestInit = {
      method,
      credentials: "include",
      headers,
      body: body ? JSON.stringify(body) : undefined,
    };

    let res = await fetch(`${this.baseUrl}${path}`, fetchOpts);

    // Retry on CSRF rejection (same as request())
    if (res.status === 403) {
      const errJson = (await res.clone().json().catch(() => null)) as
        | { error?: { code?: string } }
        | null;
      const code = errJson?.error?.code;
      if (code === "CSRF_INVALID" || code === "CSRF_MISSING") {
        clearCsrfToken();
        const retryToken = await getCsrfToken();
        if (retryToken) {
          (fetchOpts.headers as Record<string, string>)["X-CSRF-Token"] = retryToken;
          res = await fetch(`${this.baseUrl}${path}`, fetchOpts);
        }
      }
    }

    // Auto-refresh on 401 (same as request())
    //
    // ★Uses the same exclusion helper as the other three retry sites. No caller
    //  of `streamPost` hits an excluded path today — its three callers are all
    //  /v1/content/* streaming routes — but "the one retry site that decides
    //  this for itself" is exactly how the next one gets it wrong.
    if (res.status === 401 && !skipsAuthRetry(path)) {
      const refreshed = await this.tryRefresh();
      if (refreshed) {
        res = await fetch(`${this.baseUrl}${path}`, fetchOpts);
      }
    }

    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as
        | { error?: { code?: string; message?: string; details?: unknown } }
        | null;
      const error = json?.error;
      throw new ApiError(
        error?.code || "STREAM_ERROR",
        error?.message || `Request failed (${res.status})`,
        res.status,
        requestIdOf(json as Record<string, unknown> | null),
        error?.details
      );
    }

    return res;
  }
}

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    /**
     * `meta.request_id` from the api envelope, when the response had
     * one. The api puts it on EVERY response and logs the full provider
     * detail against it, so this is the handle that lets support find
     * what actually went wrong — without us rendering raw provider text
     * (which can carry internal ids and config names) to the user.
     */
    public requestId?: string,
    /**
     * `error.details` from the api envelope, verbatim.
     *
     * ★Structured 409s carry the caller's next decision in here, not just prose:
     * the LinkedIn Page toggle refuses with QUEUED_POSTS_AFFECTED and returns the
     * scheduled posts the change would break, so the dialog can list them and
     * offer a choice. Dropping details on the floor — as this class did — left a
     * client with nothing but a message string and no way to act on it.
     *
     * `unknown` on purpose: the shape is per-code, and each caller narrows the
     * one it asked for rather than this class pretending to know them all.
     */
    public details?: unknown,
    /** Whole seconds from the response's `Retry-After` header, when it sent one (a throttled call says how long to wait). */
    public retryAfterSec?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** `Retry-After` as whole seconds (a delay, not a date); undefined when absent or not a number. */
function retryAfterOf(res: Response): number | undefined {
  const raw = res.headers?.get?.("Retry-After");
  return raw && /^\d{1,5}$/.test(raw.trim()) ? Number(raw.trim()) : undefined;
}

/** Pull `meta.request_id` out of a parsed api envelope, if present. */
function requestIdOf(json: Record<string, unknown> | null | undefined): string | undefined {
  const meta = json?.meta as { request_id?: unknown } | undefined;
  return typeof meta?.request_id === "string" && meta.request_id !== "unknown"
    ? meta.request_id
    : undefined;
}

export const api = new ApiClient(API_URL);
