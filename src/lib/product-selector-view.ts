/** What the product selector says, from the search's answer. Pure, so every line can be tested on its own. */
import type { ProductFilters, ProductSearchItem } from "@/lib/api/product-search";
import { minorToMajor, minorUnitExponent } from "@/lib/money";
import { fmtNum, numberFormatter } from "@/lib/number-format";

/** A photo whose longer side is under this is "Small photo" (api `SMALL_PHOTO_PX`). */
export const SMALL_PHOTO_PX = 600;

export const SELECTOR_COPY = {
  title: "Choose products",
  searchLabel: (total: number | undefined) => (total ? `Search your ${fmtNum(total)} ${total === 1 ? "product" : "products"}` : "Search your products"),
  help: "Type a name, or say what you want in plain words. The whole catalogue is searched.",
  understoodAs: "Understood as:",
  clearAll: "Clear all",
  removeFilter: (chip: string) => `Remove filter: ${chip}`,
  chosen: "Chosen",
  choose: "Choose",
  smallPhoto: "Small photo",
  matchLine: (matched: number, total: number) => `${fmtNum(matched)} of ${fmtNum(total)} match`,
  chosenOf: (n: number, max: number | undefined) => (max === undefined ? `${fmtNum(n)} chosen` : `${fmtNum(n)} of ${fmtNum(max)} chosen`),
  use: (n: number) => `Use ${fmtNum(n)} ${n === 1 ? "product" : "products"}`,
  cancel: "Cancel",
  showMore: "Show more",
  loading: "Loading your products",
  understand: "Understand this for me",
  understanding: "Reading your words…",
  nothingRead: "Nothing more could be read from those words.",
  noMatch: "No product matches",
  noProducts: "No products yet",
  noProductsStudio: "Connect your store, or upload a photo of your own.",
  noProductsOther: "Connect your store to see your products here.",
  unreadable: "Your products couldn't be read.",
  tryAgain: "Try again",
  importing: "Getting photos from your store…",
  searching: "Searching your products",
  lost: "We lost the connection, so we can't tell if that went through. Try again: the same press is never charged twice.",
  fromStore: (name: string) => `Products from ${name}`,
  namesUnreadable: "Product names couldn't be read.",
  unnamed: (n: number, why: "reading name" | "name not read" | "no longer listed") => `Product ${n} (${why})`,
  noneAllowed: "None of these products can be added here.",
  noneAllowedYet: (n: number) => `None of the first ${fmtNum(n)} products can be added here. Search by name to narrow it.`,
} as const;

export function formatMinor(minor: number, currency: string | undefined): string {
  // With no currency seen yet, a bare figure: never a guessed symbol.
  if (!currency) return fmtNum(minor / 100);
  const major = minorToMajor(minor, currency);
  const digits = Number.isInteger(major) ? 0 : minorUnitExponent(currency);
  return numberFormatter({ style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(major);
}

export function priceText(item: Pick<ProductSearchItem, "priceMinor" | "maxPriceMinor" | "currency">): string | null {
  const { priceMinor: low, maxPriceMinor: high, currency } = item;
  if (low === undefined) return null;
  return high !== undefined && high > low ? `${formatMinor(low, currency)} to ${formatMinor(high, currency)}` : formatMinor(low, currency);
}

/** ★Unknown stock says nothing: it is never shown as in or out. */
export function stockText(stock: ProductSearchItem["stock"] | undefined): string | null {
  if (stock?.state === "out") return "Out of stock";
  if (stock?.state !== "in") return null;
  return stock.quantity !== undefined && stock.quantity > 0 ? `${fmtNum(stock.quantity)} in stock` : "In stock";
}

export const itemMeta = (item: ProductSearchItem): string => [priceText(item), stockText(item.stock)].filter(Boolean).join(" · ");

export const isSmallPhoto = (photo: ProductSearchItem["photo"]): boolean =>
  !!photo?.width && !!photo.height && Math.max(photo.width, photo.height) < SMALL_PHOTO_PX;

export type FilterChip = { key: "words" | "exclude" | "price" | "inStock"; label: string; without: ProductFilters };

/** The removable "Understood as" chips. `without` is what is left when that chip is pressed. */
export function filterChips(f: ProductFilters, currency: string | undefined): FilterChip[] {
  const chips: FilterChip[] = [];
  const { words, exclude, priceMin, priceMax, inStock } = f;
  if (words?.length) chips.push({ key: "words", label: `Name: ${words.join(", ")}`, without: { ...f, words: undefined } });
  if (exclude?.length) chips.push({ key: "exclude", label: `Not: ${exclude.join(", ")}`, without: { ...f, exclude: undefined } });
  if (priceMin !== undefined || priceMax !== undefined) {
    const label =
      priceMin !== undefined && priceMax !== undefined
        ? `${formatMinor(priceMin, currency)} to ${formatMinor(priceMax, currency)}`
        : priceMax !== undefined
          ? `Under ${formatMinor(priceMax, currency)}`
          : `Over ${formatMinor(priceMin!, currency)}`;
    chips.push({ key: "price", label, without: { ...f, priceMin: undefined, priceMax: undefined } });
  }
  if (inStock !== undefined) chips.push({ key: "inStock", label: inStock ? "In stock" : "Out of stock", without: { ...f, inStock: undefined } });
  return chips;
}

export const hasFilters = (f: ProductFilters): boolean => !!(f.words?.length || f.exclude?.length || f.priceMin !== undefined || f.priceMax !== undefined || f.inStock !== undefined);

/** The sentence under "No product matches". */
export function noMatchText(f: ProductFilters, currency: string | undefined): string {
  const chips = filterChips(f, currency);
  const limits = chips
    .filter((c) => c.key !== "words" && c.key !== "exclude")
    .map((c) => (c.key === "inStock" ? c.label.toLowerCase() : c.label.replace(/^(Under|Over)/, (w) => w.toLowerCase())));
  const named = chips.some((c) => c.key === "words");
  if (!limits.length) return "Nothing has that name. Try other words.";
  return `Nothing is ${limits.join(" and ")}${named ? " with that name" : ""}. Remove a filter above to widen the search.`;
}
