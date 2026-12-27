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

export function useCommerceSummary() {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  return useQuery<CommerceSummary>({
    queryKey: [SUMMARY_KEY, org?._id ?? null, store.merchantId ?? null],
    queryFn: () => api.get<CommerceSummary>(store.path("/v1/commerce/summary")),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 5 * 60_000,
    // A missing store returns 4xx (NO_STORE_CONNECTED) — don't hammer it.
    retry: false,
  });
}

/** The at-risk count as it stood when the page's window opened, by the same 30-day definition as today's count; null when the api could not tell it honestly. */
export interface AtRiskPrior {
  count: number;
  scanned: number;
  asOf: string;
  /** The window's length: "than 28 days ago". */
  windowDays: number;
}

/**
 * ★ITS OWN READ (`GET /v1/commerce/summary/prior`), not part of the summary: the tile draws its count from the summary at once and the change line fills in when this arrives.
 * A failed read is an error here and the tile shows no line (never "0 more").
 */
export function useAtRiskPrior(w: { from: string; to: string }) {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  return useQuery<AtRiskPrior | null>({
    queryKey: [SUMMARY_KEY, "prior", org?._id ?? null, store.merchantId ?? null, w.from, w.to],
    queryFn: () => api.get<AtRiskPrior | null>(store.path(`/v1/commerce/summary/prior?from=${w.from}&to=${w.to}`)),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 5 * 60_000,
    retry: false,
  });
}
