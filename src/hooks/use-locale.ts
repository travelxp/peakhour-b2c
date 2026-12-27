"use client";

import { useCallback, useMemo } from "react";
import { useBusinessZoneState } from "@/providers/business-zone-provider";
import { useAuth } from "@/providers/auth-provider";
import {
  formatDate as _formatDate,
  formatDateTime as _formatDateTime,
  formatCurrency as _formatCurrency,
  formatNumber as _formatNumber,
  formatRelativeTime as _formatRelativeTime,
  localeOf,
  withBusinessZone,
  numberLocaleForCountry,
} from "@/lib/locale";

/** What a date reads while the business zone is still being read, and when that read failed. */
export const ZONE_PENDING = "…";
export const ZONE_FAILED = "-";
/** What a date reads when the business holds no zone at all (a banner says how to pick one). Never UTC, never the browser's zone. */
export const ZONE_UNSET = "Zone not set";

/**
 * Convenience hook that binds locale helpers to the current user's preferences.
 *
 * Usage:
 *   const { formatDate, formatCurrency } = useLocale();
 *   return <span>{formatDate(item.publishedAt)}</span>;
 */
export function useLocale() {
  const { user, org, business } = useAuth();
  // the business zone, resolved ONCE by the dashboard layout's provider (not per component)
  const zoneState = useBusinessZoneState();
  const zone = zoneState?.zone ?? null;
  // ★ONLY DATE AND TIME TEXT WAITS FOR THE ZONE (never a page): a short placeholder until it is known, "-" when the read failed (never formatted in the browser's zone), and a "Zone not set" mark for a business that holds no zone
  //  at all (a banner links to Settings > General to pick one). ★NEVER UTC and never the browser's zone (owner rule).
  const pending = zoneState?.status === "pending";
  const failed = zoneState?.status === "error";
  // ★A DASHBOARD WITH NO BUSINESS OPEN (a provider, ready, with no zone and not "unset") has no zone to format in: it reads the same "Zone not set" mark, never UTC and never the browser's zone.
  //  With NO provider (the CMS, which has no business) dates are formatted in the staff zone (IST) by `lib/locale`.
  const unset = zoneState?.unset === true || (zoneState !== undefined && zoneState.status === "ready" && zone === null);
  const userPrefs = user?.preferences ?? null;
  // the business zone, never the person's own saved one
  const prefs = useMemo(() => withBusinessZone(userPrefs, zone), [userPrefs, zone]);
  // ★One business currency (A1-14): the business's, else the org's; never a guessed "USD".
  const currency = business?.currency ?? org?.currency ?? null;
  const numberDefault = numberLocaleForCountry(business?.country);

  const formatDate = useCallback(
    (date: string | Date | null | undefined, options?: Intl.DateTimeFormatOptions) =>
      // no date is answered exactly as before (the formatter's own empty mark), whatever the zone is doing: there is nothing to place in a zone
      date && pending ? ZONE_PENDING : date && failed ? ZONE_FAILED : date && unset ? ZONE_UNSET : _formatDate(date, prefs, options),
    [prefs, pending, failed, unset],
  );

  const formatDateTime = useCallback(
    (date: string | Date | null | undefined) => (date && pending ? ZONE_PENDING : date && failed ? ZONE_FAILED : date && unset ? ZONE_UNSET : _formatDateTime(date, prefs)),
    [prefs, pending, failed, unset],
  );

  // ★FOR A SENTENCE: the date, or null when it cannot be shown (zone still being read, unreadable, unset, or no date), so the sentence drops or rewords the clause instead of reading "ends on Zone not set."
  const formatDateOrNull = useCallback(
    (date: string | Date | null | undefined, options?: Intl.DateTimeFormatOptions): string | null => (!date || pending || failed || unset ? null : _formatDate(date, prefs, options)),
    [prefs, pending, failed, unset],
  );

  const formatCurrency = useCallback(
    (amount: number) => _formatCurrency(amount, prefs, currency, numberDefault),
    [prefs, currency, numberDefault],
  );

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) =>
      _formatNumber(value, prefs, options, numberDefault),
    [prefs, numberDefault],
  );

  const formatRelativeTime = useCallback(
    (date: string | Date | null | undefined) => _formatRelativeTime(date, prefs),
    [prefs],
  );

  const locale = localeOf(prefs);

  return { formatDate, formatDateOrNull, formatDateTime, formatCurrency, formatNumber, formatRelativeTime, locale };
}
