/**
 * A failing API is not asked on every request (2026-12-31). Failures are never
 * cached (`unstable_cache` keeps good values only), so during an outage each page
 * request would wait and call the API again.
 *
 * ★ONE RULE, per key: after `FAILURES_TO_HOLD` failed reads with no successful
 * read between them, the guarded load THROWS at once for `FAILURE_HOLD_MS`. A
 * success clears the count and the hold. One blip or one slow answer holds
 * nothing. When a hold ends the next request asks; if that fails, it holds again.
 *
 * ★USE IT INSIDE THE CACHED FUNCTION. That runs only on a cache miss or a
 * refresh, so a good value another instance wrote is served even while this one
 * is holding. It holds no value, so it can never serve a zero or a partial price.
 * Instance memory only. ★Keys must be bounded (a two-letter country, a constant).
 */
export const FAILURE_HOLD_MS = 20_000;
export const FAILURES_TO_HOLD = 2;

/** The API answers that mean "there is no such thing": the API itself is fine. */
export const NO_SUCH_PAGE = [400, 404, 410, 414];

/** The API answered, and not with what was asked for. */
export class ApiReadError extends Error {
  constructor(
    what: string,
    readonly status: number,
  ) {
    super(`${what} ${status}`);
    this.name = "ApiReadError";
  }
}

export class ReadHeldError extends Error {
  constructor() {
    super("read held after repeated failures");
    this.name = "ReadHeldError";
  }
}

/**
 * What a thrown read says about the API. "failed": a network error (`fetch`
 * rejects it as a TypeError), a 5xx, 408, 429, 403, or our own time limit.
 * "answered": there is no such thing. "neither": anything else, which leaves the
 * count as it was.
 */
function outcome(err: unknown): "failed" | "answered" | "neither" {
  if (err instanceof ApiReadError) {
    if (NO_SUCH_PAGE.includes(err.status)) return "answered";
    return err.status >= 500 || [403, 408, 429].includes(err.status) ? "failed" : "neither";
  }
  const name = (err as { name?: string } | null)?.name;
  return err instanceof TypeError || name === "TimeoutError" || name === "AbortError" ? "failed" : "neither";
}

export function createFailureHold() {
  const failures = new Map<string, number>();
  const heldUntil = new Map<string, number>();
  const successes = new Map<string, number>();

  function succeeded(key: string): void {
    failures.delete(key);
    heldUntil.delete(key);
    successes.set(key, (successes.get(key) ?? 0) + 1);
  }

  return async function guard<T>(key: string, load: () => Promise<T>): Promise<T> {
    if (Date.now() < (heldUntil.get(key) ?? 0)) throw new ReadHeldError();
    const before = successes.get(key) ?? 0;
    try {
      const value = await load();
      succeeded(key);
      return value;
    } catch (err) {
      const said = outcome(err);
      if (said === "answered") succeeded(key);
      // ★A slow read that fails after another one succeeded is not "in a row".
      else if (said === "failed" && (successes.get(key) ?? 0) === before) {
        const count = (failures.get(key) ?? 0) + 1;
        failures.set(key, count);
        if (count >= FAILURES_TO_HOLD) heldUntil.set(key, Date.now() + FAILURE_HOLD_MS);
      }
      throw err;
    }
  };
}
