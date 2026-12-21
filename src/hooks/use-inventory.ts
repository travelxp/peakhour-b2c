"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";

/**
 * Commerce inventory-intelligence hooks (WS3). `useInventory` reads the free
 * stock-health summary (GET /v1/commerce/inventory); `useInventoryDiagnosis`
 * runs the paid AI diagnosis (POST /v1/commerce/inventory/diagnose, Peaks-metered).
 */

export type StockHealth = "healthy" | "watchlist" | "slow" | "at_risk";

export interface InventoryItem {
  sourceProductId: string;
  title: string;
  stock: number | null;
  /** CF-7: false when this product's stock is not counted (`stock` is then null, not zero). Optional: an api that predates it sends none, and absent reads as counted. */
  stockKnown?: boolean;
  unitsSold: number;
  daysOfCover: number | null;
  health: StockHealth;
}

export interface InventorySummary {
  windowDays: number;
  scanned: number;
  truncated: boolean;
  counts: Record<StockHealth, number>;
  /** CF-7: how many of the products scanned have stock that is not counted. They are judged on sales alone and are already inside `counts`. Optional for the same reason. */
  stockUnknown?: number;
  /** STOCK30: products whose stock the last sync could not read: all of them counted, the first few named. Optional: an api that predates it sends none. */
  stockReadFailed?: { count: number; items: Array<{ sourceProductId: string; title: string }> };
  /** STOCK30: what the sales read covered. Optional: an api that predates it sends none, and the page then says nothing about it. */
  sales?: { paidOrders: number; unitsUnmatched: number; unitsElsewhere: number; ordersWithoutLines?: number; read: "none" | "partial" | "complete" };
  /** Orders waiting for payment in the window (cash on delivery, card holds): not counted as sold. */
  awaitingPaymentOrders?: number;
  /** Products in stock (or marked available) of the scanned: with `scanned`, the sold-out total of the whole catalogue. */
  inStock?: number;
  /** Units sold of the products scored. */
  unitsSold?: number;
  items: InventoryItem[];
}

const INVENTORY_KEY = "commerce-inventory";

export function useInventory() {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  return useQuery<InventorySummary>({
    queryKey: [INVENTORY_KEY, org?._id ?? null, store.merchantId ?? null],
    queryFn: () => api.get<InventorySummary>(store.path("/v1/commerce/inventory?limit=200")),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 5 * 60_000,
    // A missing store / unsynced catalog returns a 4xx — don't hammer it.
    retry: false,
  });
}

export interface InventoryDiagnosis {
  summary: InventorySummary;
  diagnosis: string;
}

export function useInventoryDiagnosis() {
  const store = useActiveStore();
  return useMutation<InventoryDiagnosis, Error>({
    mutationFn: () => api.post<InventoryDiagnosis>(store.path("/v1/commerce/inventory/diagnose"), {}),
  });
}
