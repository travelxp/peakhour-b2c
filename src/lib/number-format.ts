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
let current: string | undefined;

/** Set by the auth provider: the person's number format, else the business country's locale, else undefined (en-US). */
export function setNumberLocale(locale: string | null | undefined): void {
  current = locale || undefined;
}

/** The resolved locale (person, else business country, else en-US): the one every number and money formatter uses, never the browser's. */
export function numberLocale(): string {
  return current ?? DEFAULT_LOCALE;
}

export const DEFAULT_NUMBER_LOCALE = DEFAULT_LOCALE;

/** Format a number with the person's (or the business's) separators. */
export function fmtNum(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(current ?? DEFAULT_LOCALE, options).format(value);
}
