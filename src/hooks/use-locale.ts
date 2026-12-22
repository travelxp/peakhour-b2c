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
  const { user, org } = useAuth();
  // the business zone, resolved ONCE by the dashboard layout's provider (not per component)
  const zoneState = useBusinessZoneState();
  const zone = zoneState?.zone ?? null;
  // ★ONLY DATE AND TIME TEXT WAITS FOR THE ZONE (never a page): a short placeholder until it is known, "-" when the read failed (never formatted in the browser's zone), and a "Zone not set" mark for a business that holds no zone
  //  at all (a banner links to Settings > General to pick one). ★NEVER UTC and never the browser's zone (owner rule).
  const pending = zoneState?.status === "pending";
  const failed = zoneState?.status === "error";
  const unset = zoneState?.unset === true;
  const userPrefs = user?.preferences ?? null;
  // the business zone, never the person's own saved one
  const prefs = useMemo(() => withBusinessZone(userPrefs, zone), [userPrefs, zone]);
  const orgCurrency = org?.currency ?? null;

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

  const formatCurrency = useCallback(
    (amount: number) => _formatCurrency(amount, prefs, orgCurrency),
    [prefs, orgCurrency],
  );

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) =>
      _formatNumber(value, prefs, options),
    [prefs],
  );

  const formatRelativeTime = useCallback(
    (date: string | Date | null | undefined) => _formatRelativeTime(date, prefs),
    [prefs],
  );

  const locale = localeOf(prefs);

  return { formatDate, formatDateTime, formatCurrency, formatNumber, formatRelativeTime, locale };
}
