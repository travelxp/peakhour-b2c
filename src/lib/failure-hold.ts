/**
 * A failed read is retried soon, but not on every request (2026-12-31). Failures
 * are never cached (`unstable_cache` keeps good values only), so during an API
 * outage each page request would wait and call the API again.
 *
 * ★USE IT INSIDE THE CACHED FUNCTION. That runs only on a cache miss or a
 * refresh, so a good value another instance wrote is served even while this one
 * is holding. For `FAILURE_HOLD_MS` after a failure the guarded load THROWS at
 * once, and the caller takes the same path as for the failure itself. It holds no
 * value, so it can never serve a zero or a partial price. Instance memory only.
 */
export const FAILURE_HOLD_MS = 20_000;
/** Keys can come from a URL, so the memory is capped. */
const MAX_KEYS = 1_000;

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
    super("read held after a recent failure");
    this.name = "ReadHeldError";
  }
}

/**
 * ★Only a network error or a 5xx starts a hold. A timeout does not: the API was
 * slow once, and holding would blank prices for requests it would have answered.
 * (`fetch` rejects a network error as a TypeError; our limit as a DOMException.)
 */
export function startsHold(err: unknown): boolean {
  return err instanceof ApiReadError ? err.status >= 500 : err instanceof TypeError;
}

function remember(map: Map<string, number>, key: string, value: number): void {
  map.delete(key);
  map.set(key, value);
  if (map.size > MAX_KEYS) map.delete(map.keys().next().value!);
}

export function createFailureHold() {
  const failedAt = new Map<string, number>();
  const successes = new Map<string, number>();
  /**
   * `keys`: the load is refused while any of them is held, and a success clears
   * them all. `toHold`: which to hold after a failure (all of `keys` by default).
   */
  return async function guard<T>(
    keys: readonly string[],
    load: () => Promise<T>,
    toHold: (err: unknown) => readonly string[] = () => keys,
  ): Promise<T> {
    const now = Date.now();
    if (keys.some((k) => now - (failedAt.get(k) ?? -Infinity) < FAILURE_HOLD_MS)) throw new ReadHeldError();
    const before = new Map(keys.map((k) => [k, successes.get(k) ?? 0]));
    try {
      const value = await load();
      for (const k of keys) {
        failedAt.delete(k);
        remember(successes, k, (successes.get(k) ?? 0) + 1);
      }
      return value;
    } catch (err) {
      if (startsHold(err)) {
        for (const k of toHold(err)) {
          // ★A slow read that fails after another one succeeded says nothing: no hold.
          if ((successes.get(k) ?? 0) === (before.get(k) ?? 0)) remember(failedAt, k, Date.now());
        }
      }
      throw err;
    }
  };
}
