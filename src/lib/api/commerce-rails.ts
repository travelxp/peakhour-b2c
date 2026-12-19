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

export interface RailsData {
  supported: boolean;
  canDecide: boolean;
  currency: string | null;
  shopDomain: string | null;
  rails: RailRow[];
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

export function percent(v: number | null | undefined): string {
  return typeof v === "number" && Number.isFinite(v) ? `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%` : "—";
}

/** The theme blocks the page asks the merchant to add: true only when the theme was read and a published rail has no block. */
export function themeBlockMissing(rails: readonly RailRow[], placements: PlacementsData | null | undefined): boolean {
  if (!placements || !placements.checked) return false;
  return rails.some((r) => (r.context === "global" ? r.status.published && r.status.kind === "not_placed" : r.status.published && placements.productContextBlocks.length === 0));
}

/** The sentence under a refused press: the api's own where it wrote one for the merchant, a plain one otherwise. Always says nothing changed when nothing did. */
export function railFailure(e: unknown, what: "publish" | "unpublish" | "add" | "end"): string {
  const err = (e ?? {}) as { status?: unknown; code?: unknown; message?: unknown };
  const status = typeof err.status === "number" ? err.status : null;
  const code = typeof err.code === "string" ? err.code : null;
  const message = typeof err.message === "string" && err.message.trim() ? err.message : null;
  if (status === 403 || code === "NOT_AUTHORISED" || code === "FORBIDDEN") return "Only an owner or admin can change a Smart rail.";
  if (status === 401) return "You have been signed out. Sign in again, then try once more.";
  if ((status === 409 || status === 400 || code === "CONFLICT" || code === "BAD_REQUEST") && message) return message;
  if (status === 404) return "That rail was not found. The list will refresh.";
  const verb = { publish: "publish this rail", unpublish: "switch this rail off", add: "add this rail", end: "end this test" }[what];
  return `We could not ${verb} just now. Nothing was changed. Try again.`;
}
