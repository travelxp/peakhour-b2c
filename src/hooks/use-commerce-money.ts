"use client";

import { useCallback } from "react";
import { useLocale } from "@/hooks/use-locale";
import { minorToMajor } from "@/lib/money";

/** Money in the STORE's currency (never a hardcoded symbol, rule E13). `null` minor reads "—" (not known), never 0. */
export function useCommerceMoney() {
  const { formatNumber } = useLocale();
  return useCallback(
    (minor: number | null | undefined, currency: string | null | undefined, opts: { decimals?: boolean } = {}) => {
      if (minor === null || minor === undefined) return "—";
      const cur = currency ?? "USD";
      return formatNumber(minorToMajor(minor, cur), { style: "currency", currency: cur, maximumFractionDigits: opts.decimals ? 2 : 0 });
    },
    [formatNumber],
  );
}
