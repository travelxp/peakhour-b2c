"use client";

import { useCallback } from "react";
import { useAuth } from "@/providers/auth-provider";
import {
  formatDate as _formatDate,
  formatDateTime as _formatDateTime,
  formatCurrency as _formatCurrency,
  formatNumber as _formatNumber,
  formatRelativeTime as _formatRelativeTime,
  localeOf,
  numberLocaleForCountry,
} from "@/lib/locale";

/**
 * Convenience hook that binds locale helpers to the current user's preferences.
 *
 * Usage:
 *   const { formatDate, formatCurrency } = useLocale();
 *   return <span>{formatDate(item.publishedAt)}</span>;
 */
export function useLocale() {
  const { user, org, business } = useAuth();
  const prefs = user?.preferences ?? null;
  // ★One business currency (A1-14): the business's, else the org's; never a guessed "USD".
  const currency = business?.currency ?? org?.currency ?? null;
  const numberDefault = numberLocaleForCountry(business?.country);

  const formatDate = useCallback(
    (date: string | Date | null | undefined, options?: Intl.DateTimeFormatOptions) =>
      _formatDate(date, prefs, options),
    [prefs],
  );

  const formatDateTime = useCallback(
    (date: string | Date | null | undefined) => _formatDateTime(date, prefs),
    [prefs],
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

  return { formatDate, formatDateTime, formatCurrency, formatNumber, formatRelativeTime, locale };
}
