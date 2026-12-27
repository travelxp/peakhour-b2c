"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { ASK_ITEM_ID } from "@/lib/ask-action-links";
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
  /** The price before the sale, when the store marks one above the price; absent on an older api, null when there is none. */
  compareAtMinor?: number | null;
  currency: string | null;
  status: string;
  channel: string;
  health: ListingHealth;
  /** Characters of visible text in the description; 0 = none at all. Absent on an older api. */
  descriptionChars?: number;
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
  /** The store's own address (`<handle>.myshopify.com`), for a link to a product's page in its admin; null or absent when unknown. */
  shopDomain?: string | null;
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

/**
 * ONE product by our own id (the api reads it in the same org, business and store scope as the list). For a link to a product that is not on the page loaded
 * (an Ask answer's "Open product" past the first 100). `enabled` is false while the product is already in hand.
 */
export function useCommerceProduct(productId: string, enabled: boolean) {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  const id = ASK_ITEM_ID.test(productId) ? productId : "";
  return useQuery<CatalogPage>({
    queryKey: [CATALOG_KEY, "one", org?._id ?? null, id, store.merchantId ?? null],
    queryFn: () => api.get<CatalogPage>(store.path(`/v1/commerce/catalog?page=1&limit=1&productId=${encodeURIComponent(id)}`)),
    enabled: enabled && !!id && isAuthenticated && !!org?._id,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

// past this many pages (2,000 products) the list is not complete, and nothing is hidden on the strength of it
const ACTIVE_PAGES = 20;

/** The store ids of the products that are on sale (the catalogue lists active ones only), for a picker that must not offer a draft or archived one. */
export function useActiveProductIds(enabled: boolean) {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  return useQuery<{ ids: string[]; complete: boolean }>({
    queryKey: [CATALOG_KEY, "active-ids", org?._id ?? null, store.merchantId ?? null],
    queryFn: async () => {
      const ids: string[] = [];
      let pages = 1;
      for (let page = 1; page <= pages && page <= ACTIVE_PAGES; page++) {
        const p = await api.get<CatalogPage>(store.path(`/v1/commerce/catalog?page=${page}&limit=100`));
        for (const i of p.items) if (i.sourceProductId) ids.push(i.sourceProductId);
        pages = p.pages;
      }
      return { ids, complete: pages <= ACTIVE_PAGES };
    },
    enabled: enabled && isAuthenticated && !!org?._id,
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
