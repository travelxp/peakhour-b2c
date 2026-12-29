import { api, newActionKey } from "@/lib/api";

/**
 * The one product search every product selector reads (peakhour-api `/v1/commerce/product-search`, session org and business scoped).
 * The sentence is read by RULES on the server (price, "in stock", name words): free. A model is used only by `understand`, which the merchant presses and pays for.
 */

export type ProductStock = { state: "in" | "out" | "unknown"; quantity?: number };

export interface ProductSearchItem {
  productId: string;
  sourceProductId: string;
  title: string;
  /** Minor units of `currency`. */
  priceMinor?: number;
  maxPriceMinor?: number;
  currency?: string;
  stock: ProductStock;
  photo?: { url: string; width?: number; height?: number; mediaId?: string };
}

/** What the rules (or the paid read) took the sentence to mean. Prices are minor units of the store's currency. */
export interface ProductFilters {
  words?: string[];
  /** The name must hold none of these ("Not: hamper"). */
  exclude?: string[];
  priceMin?: number;
  priceMax?: number;
  /** true: in stock. false: out of stock. Absent: either. */
  inStock?: boolean;
  /** The currency a price filter is in (client only: sent back with `read=0`). */
  currency?: string;
}

export interface ProductSearchResult {
  items: ProductSearchItem[];
  matched: number;
  total: number;
  understood: ProductFilters;
  /** True when the rules could not make sense of the sentence. */
  leftOver: boolean;
  /** `token` is the signed price of the paid read, sent back with it. */
  understand: { available: boolean; peaks?: number; token?: string; expiresAt?: number };
  /** The store's currency, sent even when nothing matched. */
  currency?: string;
  next?: string;
}

export interface ProductSearchParams {
  q?: string;
  /** Set after a chip is removed (or after the paid read): `q` is not parsed again, these are used as they are. */
  filters?: ProductFilters;
  withPhoto?: boolean;
  limit?: number;
  after?: string;
  /** The store (`cmrc_merchants` id) whose products these are; Studio names none. */
  merchantId?: string;
  /** Just these `sourceProductId`s, whatever else is asked (to name a saved choice). */
  ids?: string[];
}

const PATH = "/v1/commerce/product-search";

export function productSearchPath({ q, filters, withPhoto, limit = 50, after, merchantId, ids }: ProductSearchParams): string {
  const p = new URLSearchParams();
  if (ids) p.set("ids", ids.join(","));
  else if (filters) {
    p.set("read", "0");
    if (filters.words?.length) p.set("words", filters.words.join(" "));
    if (filters.exclude?.length) p.set("exclude", filters.exclude.join(" "));
    if (filters.priceMin !== undefined) p.set("priceMin", String(filters.priceMin));
    if (filters.priceMax !== undefined) p.set("priceMax", String(filters.priceMax));
    if (filters.inStock !== undefined) p.set("inStock", filters.inStock ? "1" : "0");
    if (filters.currency) p.set("currency", filters.currency);
  } else if (q) p.set("q", q.slice(0, 200));
  if (withPhoto) p.set("withPhoto", "1");
  if (merchantId) p.set("merchantId", merchantId);
  p.set("limit", String(limit));
  if (after) p.set("after", after);
  return `${PATH}?${p.toString()}`;
}

export const productSearchApi = {
  search: (params: ProductSearchParams) => api.get<ProductSearchResult>(productSearchPath(params)),
  /** CHARGED. `headers` are the press's own (`understandHeaders`): a retry of the same press sends them again, so it is never charged twice. */
  understand: (q: string, headers: Record<string, string>, merchantId?: string) =>
    api.post<{ understood: ProductFilters; currency?: string }>(`${PATH}/understand${merchantId ? `?merchantId=${encodeURIComponent(merchantId)}` : ""}`, { q: q.slice(0, 200) }, headers),
};

/** One press: its Idempotency-Key and the signed price the merchant saw when there is one. */
export const understandHeaders = (quoteToken?: string): Record<string, string> => ({ ...newActionKey(), ...(quoteToken ? { "x-peaks-quote": quoteToken } : {}) });
