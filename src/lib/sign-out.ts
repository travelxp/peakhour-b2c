import { api, ApiError, API_BASE_URL } from "./api";

/** ★The api's own "unauthorised", read from its JSON. A 401 page from a proxy, a firewall or deployment protection says nothing. */
const sessionOver = (err: unknown) => err instanceof ApiError && err.status === 401 && err.code === "UNAUTHORIZED";

/** 10 s to answer; after that it counts as failed and the request is aborted, so its late answer cannot act. */
const inTime = <T>(work: (signal: AbortSignal) => Promise<T>) =>
  new Promise<T>((done, fail) => {
    const stop = new AbortController();
    setTimeout(() => {
      stop.abort();
      fail();
    }, 10_000);
    work(stop.signal).then(done, fail);
  });

/** The api's own JSON 401, read raw: the client's refresh-and-replay must not get a say here. */
async function refused(method: string, path: string, code: RegExp, signal: AbortSignal) {
  const res = await fetch(API_BASE_URL + path, { method, credentials: "include", signal });
  return res.status === 401 && code.test((await res.json()).error?.code);
}

/** Resolves only when the session is over. A throw means the cookie may still be live, so say so. */
export async function signOut(): Promise<void> {
  try {
    await inTime((signal) => api.post("/v1/auth/logout", undefined, undefined, signal));
  } catch (err) {
    if (sessionOver(err)) return;
    // The api may have done it and only the answer was lost: ask. ★A refused /me alone is also what an expired access token
    // over a live refresh cookie looks like, so the refresh must be refused too. Anything else is a failure.
    const over = await inTime(
      async (signal) =>
        (await refused("GET", "/v1/auth/me", /^UNAUTHORIZED$/, signal)) &&
        (await refused("POST", "/v1/auth/refresh", /REFRESH_TOKEN$/, signal)),
    ).catch(() => false);
    if (!over) throw err;
  }
}
