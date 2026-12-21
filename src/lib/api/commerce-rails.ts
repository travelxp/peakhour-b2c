/**
 * Typed adapter for Commerce > Smart rails (`/v1/commerce/rails*`, peakhour-api src/v1/routes/commerce/rails.ts). Pure: path builders, the api's response
 * types and the sentences the page shows for them. The hooks that call them are `@/hooks/use-commerce-rails`.
 *
 * ★The api decides every state (`status`, `mirror`, the theme check). Nothing here infers "Live" from a click, and a theme that could not be read is
 * "could not check", never "not on your theme".
 */

const COMMERCE = "/v1/commerce";

export const railPaths = {
  list: `${COMMERCE}/rails`,
  create: `${COMMERCE}/rails`,
  suggestions: `${COMMERCE}/rails/suggestions`,
  placements: `${COMMERCE}/rails/placements`,
  fromSuggestion: `${COMMERCE}/rails/from-suggestion`,
  publish: (zoneId: string) => `${COMMERCE}/rails/${encodeURIComponent(zoneId)}/publish`,
  unpublish: (zoneId: string) => `${COMMERCE}/rails/${encodeURIComponent(zoneId)}/unpublish`,
  endTest: (zoneId: string) => `${COMMERCE}/rails/${encodeURIComponent(zoneId)}/experiment/end`,
} as const;

export type RailStatusKind = "draft" | "previewing" | "live" | "scheduled" | "ended" | "paused" | "not_placed" | "sync_failed" | "syncing";
export type RailTone = "success" | "info" | "warning";

export interface RailPerformance {
  days: number;
  impressions: number;
  clicks: number;
  ctr: number | null;
  /** Orders the rail is credited with. The storefront's claim, so the page says "credited". */
  orders: number;
  liftStatus: string;
  experiment: RailTest | null;
}

export interface RailArm {
  sessions: number;
  impressions: number;
  clicks: number;
  ctr: number | null;
  /** Adds to cart per view of the shelf; null with no views. */
  addToCartRate?: number | null;
  orders: number;
  conversion: number | null;
}

/** The running A/B test of one rail. */
export interface RailTest {
  variantStrategy: string;
  splitPct: number;
  daysRunning: number;
  arms: { a: RailArm; b: RailArm };
  result: { verdict: "b_ahead" | "a_ahead" | "not_enough_data"; label: string; note: string };
}

export interface RailRow {
  zoneId: string;
  title: string | null;
  railType: string | null;
  context: "global" | "product";
  status: { kind: RailStatusKind; label: string; tone: RailTone; published: boolean };
  rankingStrategy: string | null;
  refresh: { mode: "auto" | "manual"; lastRefreshedAt: string | null; nextRefreshAt: string | null };
  productCount: number;
  servingCount: number | null;
  mirror: { state: string; reason: string | null };
  storeUrl?: string;
  performance: RailPerformance | null;
}

export interface RailSuggestion {
  railType: string;
  title: string;
  why: string;
  evidenceLine: string;
  rail?: { zoneId: string; title: string; status: { kind: RailStatusKind; label: string; tone: RailTone; published: boolean } };
}

/** The four tiles, for all rails at once (the api counts an order and a product line once however many rails it is credited to). */
export interface RailTotals {
  days: number;
  clicks: number;
  previousClicks: number;
  /** Null when the read was cut short: never a short count passed off as the total. */
  orders: number | null;
  /** Null when an order had no price, the currencies were mixed, or the read was cut short. */
  sales: number | null;
  currency: string | null;
  truncated: boolean;
}

export interface RailsData {
  supported: boolean;
  canDecide: boolean;
  currency: string | null;
  shopDomain: string | null;
  rails: RailRow[];
  /** Null when the api could not read the tiles (the list is still good). */
  totals?: RailTotals | null;
}

export interface RailSuggestionsData {
  suggestions: RailSuggestion[];
}

/** The answer of Add as draft: `reused` is a rail the suggestion already had (it may be live), `active` whether shoppers see it. */
export interface AddRailAnswer {
  zoneId: string;
  title: string;
  active: boolean;
  reused: boolean;
}

/** The kinds "New rail" offers (api NEW_RAIL_TYPES): each is filled and kept fresh by Peakhour. Your own rules and pinned products stay in the Shopify app. */
export const NEW_RAIL_KINDS = [
  { railType: "bestsellers", name: "Best sellers", about: "What sold the most lately." },
  { railType: "trending", name: "Trending now", about: "What more shoppers are looking at and buying lately." },
  { railType: "new_arrivals", name: "New arrivals", about: "Your newest products." },
  { railType: "price_drops", name: "Price drops", about: "Products that cost less than they did." },
  { railType: "back_in_stock", name: "Back in stock", about: "Products that have just come back." },
  { railType: "low_inventory", name: "Selling out soon", about: "Products with only a few left." },
  { railType: "dead_stock", name: "Slow-moving stock", about: "Products that have not sold for a while." },
  { railType: "frequently_bought_together", name: "Bought together", about: "On product pages: what shoppers buy with that product." },
] as const;

export interface NewRailAnswer {
  zoneId: string;
  title: string;
  active: boolean;
  productCount: number;
}

export type InstallPageKey = "index" | "product" | "collection" | "cart";

export interface PlacementZone {
  zoneId: string;
  placements: Array<{ template: string; state: string }>;
}

/** `checked: false` is "the theme could not be read". */
export type PlacementsData =
  | { checked: false }
  | { checked: true; zones: PlacementZone[]; unboundBlocks: unknown[]; unresolvedBlocks: unknown[]; productContextBlocks: unknown[]; editorLinks: Record<InstallPageKey, string> };

// -- words ----------------------------------------------------------------------------------------

const STRATEGY_WORDS: Record<string, string> = {
  bestsellers: "Best sellers",
  trending: "Trending now",
  new_arrivals: "New arrivals",
  price_drops: "Price drops",
  dead_stock: "Slow-moving stock",
  back_in_stock: "Back in stock",
  low_inventory: "Selling out soon",
  frequently_bought_together: "Bought together",
  recently_viewed: "Recently viewed",
  hand_picked: "Picked by you",
  manual: "Picked by you",
};

/** "How picked", in words: what the rail is filled by, and whether you or Peakhour keep it fresh. Never a raw key. */
export function howPicked(r: Pick<RailRow, "rankingStrategy" | "railType" | "refresh">): string {
  const key = r.rankingStrategy ?? r.railType ?? "";
  const what = STRATEGY_WORDS[key] ?? (key ? key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "Peakhour's choice");
  return r.refresh.mode === "manual" ? `${what} · you choose the products` : `${what} · refreshed by itself`;
}

const PAGE_WORDS: Record<string, string> = { index: "Home page", product: "Product page", collection: "Collection page", cart: "Cart page" };

const words = (k: string) => k.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());

/** A theme template ("product", "sections/header-group", "config/settings_data.json", "customers/account") as the place it sits on. */
export function pageWords(template: string): string {
  if (template.startsWith("sections/")) return /^sections\/header(?![a-z])/.test(template) ? "Header" : "Site-wide section";
  if (template.startsWith("config/")) return "Theme settings";
  const bare = template.replace(/^templates\//, "").replace(/\.(json|liquid)$/, "");
  if (bare.includes("/")) return words(bare.split("/").join(" "));
  const key = bare.split(".")[0] ?? bare;
  return PAGE_WORDS[key] ?? words(key);
}

/** Where a rail shows: the pages its blocks are on, or the honest reason there is none. `placements` null = the theme was not read (yet). */
export function whereWords(r: Pick<RailRow, "context" | "zoneId" | "status">, placements: PlacementsData | null | undefined): string {
  if (r.context === "product" && !r.status.published) return "Not on your store";
  if (!placements) return "Checking your theme…";
  if (!placements.checked) return "Could not check your theme";
  // a product-page rail has no zone block of its own: it shows where a product-context block is on the theme, and only while published
  if (r.context === "product") return placements.productContextBlocks.length > 0 ? "Every product page, each product's own list" : "Not on a page yet";
  const z = placements.zones.find((x) => x.zoneId === r.zoneId);
  const pages = [...new Set((z?.placements ?? []).filter((p) => p.state === "rendering" || p.state === "placed_no_impressions").map((p) => pageWords(p.template)))];
  if (pages.length > 0) return pages.join(", ");
  return r.status.published ? "Not on a page yet" : "Not on your store";
}

/** The change of the tile's number against the window before: whole percent, null when there is nothing before to compare with. */
export function clicksDelta(now: number, before: number): { value: string; tone: "good" | "bad" | "flat" } | null {
  if (before <= 0) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? { value: "0%", tone: "flat" } : { value: `${Math.abs(pct)}%`, tone: pct > 0 ? "good" : "bad" };
}

/** Money in the store's currency, two decimals (owner rule: amounts 2 dp). */
export function moneyWords(n: number, currency: string | null): string {
  try {
    return new Intl.NumberFormat("en-US", currency ? { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  } catch {
    return n.toFixed(2);
  }
}

/** Where the live rails are, for the tile's line: "on product, cart and home pages". Null when no live rail has a page we can name. */
export function livePagesWords(rails: readonly RailRow[], placements: PlacementsData | null | undefined): string | null {
  const pages = new Set<string>();
  for (const r of rails) {
    if (r.status.kind !== "live") continue;
    if (r.context === "product") { pages.add("product"); continue; }
    if (!placements || !placements.checked) continue;
    const z = placements.zones.find((x) => x.zoneId === r.zoneId);
    for (const p of z?.placements ?? []) if (p.state === "rendering" || p.state === "placed_no_impressions") pages.add(pageWords(p.template).replace(/ page$/i, "").toLowerCase());
  }
  const list = [...pages];
  if (list.length === 0) return null;
  const last = list.pop()!;
  return `on ${list.length ? `${list.join(", ")} and ${last}` : last} pages`;
}

/** What a running test says in a sentence: add to cart on the new shelf against the current one, and whether the test can say yet. */
export function testWords(t: Pick<RailTest, "splitPct" | "arms" | "result">): string {
  const a = t.arms.a.addToCartRate;
  const b = t.arms.b.addToCartRate;
  let cart = "";
  if (typeof a === "number" && typeof b === "number" && a > 0 && t.arms.a.impressions > 0 && t.arms.b.impressions > 0) {
    const pct = Math.round(((b - a) / a) * 100);
    cart = pct === 0 ? "Add to cart is the same on both shelves so far" : `Add to cart is ${Math.abs(pct)}% ${pct > 0 ? "higher" : "lower"} on the new shelf so far`;
  }
  const verdict = t.result.verdict === "b_ahead" ? "the new shelf is ahead" : t.result.verdict === "a_ahead" ? "the current shelf is ahead" : "too early to call";
  return `${100 - t.splitPct}% of shoppers see the current shelf, ${t.splitPct}% the new one. ${cart ? `${cart}; ${verdict}.` : `${verdict[0]!.toUpperCase()}${verdict.slice(1)}.`}`;
}

export function percent(v: number | null | undefined): string {
  return typeof v === "number" && Number.isFinite(v) ? `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%` : "—";
}

/** The theme blocks the page asks the merchant to add: true only when the theme was read and a published rail has no block. */
export function themeBlockMissing(rails: readonly RailRow[], placements: PlacementsData | null | undefined): boolean {
  if (!placements || !placements.checked) return false;
  return rails.some((r) => (r.context === "global" ? r.status.published && r.status.kind === "not_placed" : r.status.published && placements.productContextBlocks.length === 0));
}

/** The sentence under a refused press: the api's own where it wrote one for the merchant, a plain one otherwise. Always says nothing changed when nothing did. */
export function railFailure(e: unknown, what: "publish" | "unpublish" | "add" | "end" | "create"): string {
  const err = (e ?? {}) as { status?: unknown; code?: unknown; message?: unknown };
  const status = typeof err.status === "number" ? err.status : null;
  const code = typeof err.code === "string" ? err.code : null;
  const message = typeof err.message === "string" && err.message.trim() ? err.message : null;
  if (status === 403 || code === "NOT_AUTHORISED" || code === "FORBIDDEN") return "Only an owner or admin can change a Smart rail.";
  if (status === 401) return "You have been signed out. Sign in again, then try once more.";
  if ((status === 409 || status === 400 || code === "CONFLICT" || code === "BAD_REQUEST") && message) return message;
  if (status === 404) return "That rail was not found. The list will refresh.";
  const verb = { publish: "publish this rail", unpublish: "switch this rail off", add: "add this rail", end: "end this test", create: "add this rail" }[what];
  return `We could not ${verb} just now. Nothing was changed. Try again.`;
}
