/**
 * THE ONE DASHBOARD NUMBER FORMATTER (A1-20, owner 2026-12-22).
 *
 * Settings has a person's "number format" choice, but ~200 bare `x.toLocaleString()` calls grouped by whatever the browser said, so a person
 * who chose Indian grouping saw it on three pages only. Every dashboard number now goes through `fmtNum`: the person's preference, else the
 * business country's own locale (`numberLocaleForCountry`), else en-US (NOT the browser's: 89 of the old calls already pinned en-US, a server render and the browser must agree, and
 * the same figure must not read differently on two laptops of one team).
 *
 * ★The locale is module state, set by the auth provider on every render from /me, because most callers are plain functions in `lib/` that
 * cannot call a hook. It is per tab, and one person signs in per tab, so there is no cross-user leak. A census test
 * (`number-format.census.test.ts`) fails on a NEW bare `.toLocaleString(` so the choice cannot quietly stop applying again.
 * Dates and times keep their own formatters (`useLocale().formatDate`), which is why the census allows `new Date(...)` receivers.
 */
const DEFAULT_LOCALE = "en-US";
/** The rupee's own locale: with no person format and no known country, INR money and numbers read Indian (review round 2), never en-US. */
const INR_LOCALE = "en-IN";
let current: string | undefined;
let hintCurrency: string | undefined;
let version = 0;
const listeners = new Set<() => void>();

/**
 * Set by the auth provider: the person's number format, else the business country's locale (a KNOWN country with no listed locale passes "en-US" so the currency hint below
 * never overrides it), else undefined; and the business currency, which decides only when nothing else does (INR gives en-IN).
 */
export function setNumberLocale(locale: string | null | undefined, currency?: string | null): void {
  const next = locale || undefined;
  const nextCur = currency ? currency.toUpperCase() : undefined;
  if (next === current && nextCur === hintCurrency) return;
  current = next;
  hintCurrency = nextCur;
  version++;
  // never notify DURING a render (the provider sets this while rendering): subscribers update on the next microtask
  queueMicrotask(() => listeners.forEach((l) => l()));
}

/** useSyncExternalStore plumbing: components that format numbers but never read auth re-render when the locale changes. */
export function subscribeNumberLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export function numberLocaleVersion(): number {
  return version;
}

/** The resolved locale (person, else business country, else the currency's own for INR, else en-US): the one every number and money formatter uses, never the browser's. */
export function numberLocale(currency?: string | null): string {
  if (current) return current;
  return (currency ?? hintCurrency)?.toUpperCase() === "INR" ? INR_LOCALE : DEFAULT_LOCALE;
}

export const DEFAULT_NUMBER_LOCALE = DEFAULT_LOCALE;

/** The formatter itself, for a caller that needs more than a string (`resolvedOptions`) or an explicit `locale` (a figure formatted for another locale on purpose). */
export function numberFormatter(options?: Intl.NumberFormatOptions, locale?: string): Intl.NumberFormat {
  return new Intl.NumberFormat(locale ?? numberLocale(options?.style === "currency" ? options.currency : undefined), options);
}

/** Format a number with the person's (or the business's) separators; `locale` overrides the resolved one when a caller was handed an explicit locale. */
export function fmtNum(value: number, options?: Intl.NumberFormatOptions, locale?: string): string {
  return numberFormatter(options, locale).format(value);
}
