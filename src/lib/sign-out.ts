import { api, renewal } from "./api";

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

/**
 * Resolves only when the api answered the sign-out with a success. ★Nothing else proves it (review of #1224): its logout has no
 * auth and always answers 200, so a 401 means it did not run, and asking any other way renews the session or guesses. A throw
 * means the cookie may still be live, so say so.
 */
export async function signOut(): Promise<void> {
  renewal.off = true;
  try {
    await inTime(async (signal) => {
      await renewal.pending?.catch(() => {}); // one already out would set its cookie after the api cleared them
      await api.post("/v1/auth/logout", undefined, undefined, signal);
    });
  } finally {
    renewal.off = false;
  }
}
