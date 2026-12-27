/**
 * "Keep mid-range": a clash the person answered by leaving things as they are. The api has no place to record that (a clash is worked out again
 * from the evidence on every read), so the answer is remembered in THIS browser, per business, by the exact pair of values: the clash comes back
 * the day either side changes, and on another device. Said in the report; a stored answer would need an api.
 */
const KEY = (businessId: string) => `ph.business.kept.${businessId}`;

export function readKept(businessId: string | undefined, storage: Pick<Storage, "getItem"> | undefined = typeof window === "undefined" ? undefined : window.localStorage): Set<string> {
  if (!businessId || !storage) return new Set();
  try {
    const raw = JSON.parse(storage.getItem(KEY(businessId)) ?? "[]") as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function writeKept(businessId: string | undefined, kept: ReadonlySet<string>, storage: Pick<Storage, "setItem"> | undefined = typeof window === "undefined" ? undefined : window.localStorage): void {
  if (!businessId || !storage) return;
  try {
    // bounded: a long-lived browser keeps the newest 50
    storage.setItem(KEY(businessId), JSON.stringify([...kept].slice(-50)));
  } catch {
    // storage full or blocked: the answer holds until the page is left, which is all it can promise
  }
}
