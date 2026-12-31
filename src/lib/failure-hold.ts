/**
 * A failed read is retried soon, but not on every request (2026-12-31). Failures
 * are never cached (`unstable_cache` keeps good values only), so during an API
 * outage each page request would wait the full limit and call the API again.
 *
 * In this instance's memory only, per key: for `FAILURE_HOLD_MS` after a failure
 * the answer is `null` at once, the same `null` callers already handle.
 * ★It holds no value, so it can never serve a zero or a partial price.
 * ★Keys must be bounded (a two-letter country, a constant).
 */
export const FAILURE_HOLD_MS = 20_000;

export function holdAfterFailure() {
  const failedAt = new Map<string, number>();
  const successes = new Map<string, number>();
  return async function read<T>(key: string, load: () => Promise<T>): Promise<T | null> {
    const at = failedAt.get(key);
    if (at !== undefined && Date.now() - at < FAILURE_HOLD_MS) return null;
    const before = successes.get(key) ?? 0;
    try {
      const value = await load();
      failedAt.delete(key);
      successes.set(key, before + 1);
      return value;
    } catch {
      // ★A slow read that fails after another one succeeded says nothing: no hold.
      if ((successes.get(key) ?? 0) === before) failedAt.set(key, Date.now());
      return null;
    }
  };
}
