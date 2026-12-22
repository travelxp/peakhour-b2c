"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";

/**
 * Commerce catalog + per-listing health (GET /v1/commerce/catalog, api#837).
 * Backs the Catalog & Listings page.
 */

export interface ListingHealth {
  qualityScore: number;
  issues: string[];
}

export interface CatalogItem {
  productId: string;
  title: string;
  imageUrl: string | null;
  priceMinor: number | null;
  currency: string | null;
  status: string;
  channel: string;
  health: ListingHealth;
  sourceProductId: string | null;
  category: string | null;
  vendor: string | null;
  /** Units on hand; null = the store does not count them (never read as 0). */
  stock: number | null;
  /** Units sold in the last 30 days; null = orders not read (never read as 0). */
  unitsSold: number | null;
  /** Cost per item in MAJOR units of `currency`, or null. Null means "not on file" only when the page's cost read worked (see lib/product-cost). Absent on an older api. */
  unitCost?: number | null;
  /** False when the store's platform owns the cost field (Shopify): it is set there. Absent on an older api, which is read as not editable. */
  costEditable?: boolean;
}

export interface CatalogPage {
  channel: string;
  items: CatalogItem[];
  total: number;
  page: number;
  limit: number;
  pages: number;
  /** Active products with no cost, for the connected store. Page 1 only; absent when the cost read failed. */
  missingCostCount?: number;
}

export const CATALOG_KEY = "commerce-catalog";

export function useCommerceCatalog(page = 1, limit = 100) {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  return useQuery<CatalogPage>({
    queryKey: [CATALOG_KEY, org?._id ?? null, page, limit, store.merchantId ?? null],
    queryFn: () => api.get<CatalogPage>(store.path(`/v1/commerce/catalog?page=${page}&limit=${limit}`)),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** Human-readable label for a machine-readable listing issue. */
export const LISTING_ISSUE_LABEL: Record<string, string> = {
  short_title: "Title too short",
  missing_images: "No images",
  thin_description: "Description too thin",
  no_price: "No price set",
};
