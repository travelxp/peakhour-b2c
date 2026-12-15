import { minorUnitExponent } from "@/lib/money";
import type { CatalogItem, CatalogPage } from "@/hooks/use-commerce-catalog";

/**
 * Cost per item on the Products page, as pure functions over what GET /v1/commerce/catalog answers.
 *
 * `unitCost` is in MAJOR units of the product's own currency (19.99), or null. Null means "no cost is on file" ONLY while the cost read worked:
 * the api sends `missingCostCount` on page 1 when it did, and sends none when the read failed (every `unitCost` is then null too). So a
 * "missing" claim is made only when the count is there; without it the cost is unknown, never missing and never zero.
 */

export type CostFilterState = "known" | "unknown";

/** The cost read for this view worked: page 1 carried the store-wide count. (Later pages ask page 1's answer, see `costReadWorked`.) */
export function costReadWorked(firstPage: Pick<CatalogPage, "missingCostCount"> | undefined): boolean {
  return typeof firstPage?.missingCostCount === "number";
}

export type CostCell =
  | { kind: "known"; amount: number }
  | { kind: "missing" }
  | { kind: "unknown" };

/** What one product's cost cell shows. */
export function costCell(item: Pick<CatalogItem, "unitCost">, readWorked: boolean): CostCell {
  if (typeof item.unitCost === "number" && Number.isFinite(item.unitCost)) return { kind: "known", amount: item.unitCost };
  return readWorked ? { kind: "missing" } : { kind: "unknown" };
}

/** The products loaded that have no cost. Empty when the read failed: nothing is claimed missing. */
export function missingCostItems<T extends Pick<CatalogItem, "unitCost">>(items: readonly T[], readWorked: boolean): T[] {
  if (!readWorked) return [];
  return items.filter((i) => costCell(i, true).kind === "missing");
}

/** The sentence under a read-only cost. Only Shopify has a cost field today; any other channel that owns one is named generically. */
export function costOwnerName(channel: string | null | undefined): string {
  return (channel ?? "").toLowerCase() === "shopify" ? "Shopify" : "your store";
}

/** The number of decimals the store currency uses (the shared copy of the api's table). */
export const costDecimals = minorUnitExponent;
