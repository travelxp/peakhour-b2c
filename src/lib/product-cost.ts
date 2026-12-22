import { minorUnitExponent } from "@/lib/money";
import type { CatalogItem, CatalogPage } from "@/hooks/use-commerce-catalog";

/**
 * Cost per item on the Products page, as pure functions over what GET /v1/commerce/catalog answers.
 *
 * `unitCost` is in MAJOR units of the product's own currency (19.99), or null. Null means "no cost is on file" ONLY while the cost read worked:
 * the api sends `missingCostCount` on page 1 when it did, and sends none when the read failed (every `unitCost` is then null too). So a
 * "missing" claim is made only when the count is there; without it the cost is unknown, never missing and never zero.
 */

/** The cost read for this view worked: page 1 carried the store-wide count. (Later pages ask page 1's answer.) */
export function costReadWorked(firstPage: Pick<CatalogPage, "missingCostCount"> | undefined): boolean {
  return typeof firstPage?.missingCostCount === "number";
}

/** Where the cost read is: still asking (page 1 not back yet), worked (the count is there), or failed (page 1 came back without it, or errored). Only "failed" is a failure. */
export type CostRead = "loading" | "worked" | "failed";

export function costReadOf(first: { isPending: boolean; data: Pick<CatalogPage, "missingCostCount"> | undefined }): CostRead {
  if (first.isPending) return "loading";
  return costReadWorked(first.data) ? "worked" : "failed";
}

export type CostCell =
  | { kind: "known"; amount: number }
  | { kind: "missing" }
  /** A product that is not active (draft or archived): the count leaves it out, so it is never called missing. */
  | { kind: "not_on_sale" }
  | { kind: "loading" }
  | { kind: "unknown" };

/**
 * What one product's cost cell shows. ★THE API'S OWN TALLY: `missingCostCount` counts ACTIVE products only (and the catalog lists only those), and a
 * product with a cost on only some of its sizes (or none sellable) comes back with `unitCost` null, so it counts as missing there too.
 */
export function costCell(item: Pick<CatalogItem, "unitCost"> & { status?: string }, read: CostRead): CostCell {
  if (typeof item.unitCost === "number" && Number.isFinite(item.unitCost)) return { kind: "known", amount: item.unitCost };
  if (read === "loading") return { kind: "loading" };
  if (read === "failed") return { kind: "unknown" };
  return item.status !== undefined && item.status !== "active" ? { kind: "not_on_sale" } : { kind: "missing" };
}

/** The products loaded that have no cost. Empty unless the read worked: nothing is claimed missing while it loads or after it failed. */
export function missingCostItems<T extends Pick<CatalogItem, "unitCost"> & { status?: string }>(items: readonly T[], read: CostRead): T[] {
  if (read !== "worked") return [];
  return items.filter((i) => costCell(i, "worked").kind === "missing");
}

/** The sentence under a read-only cost. Only Shopify has a cost field today; any other channel that owns one is named generically. */
export function costOwnerName(channel: string | null | undefined): string {
  return (channel ?? "").toLowerCase() === "shopify" ? "Shopify" : "your store";
}

/** The number of decimals the store currency uses (the shared copy of the api's table). */
export const costDecimals = minorUnitExponent;
