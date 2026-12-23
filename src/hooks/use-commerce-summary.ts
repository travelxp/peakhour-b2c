"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";

/**
 * Store overview summary (GET /v1/commerce/summary). Honest outcomes
 * grounded in the connected store's catalog + inventory + our own assisted-order
 * and storefront data — no order scope required. Order-derived outcomes are
 * flagged `orderDerived.switchingOn` until order access lands (WooCommerce has it
 * today; Shopify only after the post-certification read_orders escalation).
 */

export interface CommerceSummary {
  store: { platform: string | null; currency: string | null };
  ordersConnected: boolean;
  inventory: {
    scanned: number;
    healthy: number;
    watchlist: number;
    slow: number;
    atRisk: number;
    /** Retail value of on-hand stock in the store's minor units (not cost basis). */
    stockValueRetailMinor: number;
    /** Products with stock to sell, and products counted at none; absent on an older api. A product whose stock is not counted is in `inStock`. */
    inStock?: number;
    soldOut?: number;
    /** The at-risk count one window ago by the same rule, or null when the api could not tell it honestly (never zero); absent on an older api. */
    atRiskPrior?: { count: number; scanned: number; asOf: string; windowDays: number } | null;
  };
  assistedOrders: { revenueMinor: number; count: number };
  storefront: { impressions: number; clicks: number; addToCart: number };
  pendingApprovals: number;
  orderDerived: {
    switchingOn: boolean;
    windowDays: number;
    /** GMV over the window in minor units of the store currency (0 while switching on). */
    gmvMinor: number;
    orderCount: number;
    aovMinor: number;
  };
  entitlements: { commerceAssistant: boolean };
}

const SUMMARY_KEY = "commerce-summary";

/** `w`: the page's window (its from and to), so the at-risk count and its change line follow the 7d/28d/90d picker. None: the api's default, the last 28 days. */
export function useCommerceSummary(w?: { from: string; to: string }) {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  return useQuery<CommerceSummary>({
    queryKey: [SUMMARY_KEY, org?._id ?? null, store.merchantId ?? null, w?.from ?? null, w?.to ?? null],
    queryFn: () => api.get<CommerceSummary>(store.path(w ? `/v1/commerce/summary?from=${w.from}&to=${w.to}` : "/v1/commerce/summary")),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 5 * 60_000,
    // A missing store returns 4xx (NO_STORE_CONNECTED) — don't hammer it.
    retry: false,
  });
}
