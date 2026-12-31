/**
 * A failing API is not asked on every request (2026-12-31). Failures are never
 * cached (`unstable_cache` keeps good values only), so during an outage each page
 * request would wait and call the API again. For PRICES, PACKS AND THE CATALOG
 * only: their fallback is a page without a price, never an error page.
 *
 * ★The rule, per key: after `FAILURES_TO_HOLD` failed reads in a row the guarded
 * load THROWS at once for `FAILURE_HOLD_MS`. "In a row": each began after the one
 * before it ended (two reads in flight together are one blip), with no success
 * between. When a hold ends ONE read probes the API while the others stay held:
 * a success clears everything, a failure holds again.
 *
 * ★USE IT INSIDE THE CACHED FUNCTION. That runs only on a cache miss or a
 * refresh, so a good value another instance wrote is served even while this one
 * is holding. It holds no value, so it can never serve a zero or a partial price.
 * Instance memory only. ★Keys must be bounded (a two-letter country, a constant).
 */
export const FAILURE_HOLD_MS = 20_000;
export const FAILURES_TO_HOLD = 2;
const PROBE_MARGIN_MS = 1_000;

/** The API answers that mean "there is no such thing": the API itself is fine. */
const NO_SUCH_THING = [400, 404, 410, 414];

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
    if (NO_SUCH_THING.includes(err.status)) return "answered";
    return err.status >= 500 || [403, 408, 429].includes(err.status) ? "failed" : "neither";
  }
  const name = (err as { name?: string } | null)?.name;
  return err instanceof TypeError || name === "TimeoutError" || name === "AbortError" ? "failed" : "neither";
}

/** `probeMs`: the longest the probing read can take (the guarded fetch's limit). */
export function createFailureHold(probeMs: number) {
  const failures = new Map<string, number>();
  const heldUntil = new Map<string, number>();
  const successes = new Map<string, number>();
  /** Orders starts and ends: a clock could give two of them the same instant. */
  const countedEnd = new Map<string, number>();
  let tick = 0;

  function succeeded(key: string): void {
    failures.delete(key);
    heldUntil.delete(key);
    successes.set(key, (successes.get(key) ?? 0) + 1);
  }

  return async function guard<T>(key: string, load: () => Promise<T>): Promise<T> {
    if (Date.now() < (heldUntil.get(key) ?? 0)) throw new ReadHeldError();
    // A count this high with no hold running: the hold ended, and this read is the probe.
    const probe = (failures.get(key) ?? 0) >= FAILURES_TO_HOLD;
    if (probe) heldUntil.set(key, Date.now() + probeMs + PROBE_MARGIN_MS);
    const started = ++tick;
    const before = successes.get(key) ?? 0;
    try {
      const value = await load();
      succeeded(key);
      return value;
    } catch (err) {
      const said = outcome(err);
      if (said === "answered") succeeded(key);
      else if (said === "neither") {
        if (probe) heldUntil.delete(key);
      }
      // ★Not "in a row": a success came after it began, or it was already in
      // flight when the last counted failure ended.
      else if ((successes.get(key) ?? 0) === before && (probe || started > (countedEnd.get(key) ?? 0))) {
        countedEnd.set(key, ++tick);
        const count = (failures.get(key) ?? 0) + 1;
        failures.set(key, count);
        if (count >= FAILURES_TO_HOLD) heldUntil.set(key, Date.now() + FAILURE_HOLD_MS);
      }
      throw err;
    }
  };
}
