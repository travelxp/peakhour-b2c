import { ApiError } from "@/lib/api";

/**
 * "Describe your own offer" (`/v1/commerce/offers/compose*`, peakhour-api routes/commerce/offers-compose.ts): the Shopify app's composer engine under the signed-in session. Pure: the api's answer types and the
 * sentences a screen shows for them. ★The preview's margin, clashes and Peaks price are the api's; nothing here computes a number.
 */

export interface ComposePreviewProduct {
  id: string;
  title: string;
  priceMinor: number;
  currency: string;
  /** Margin after the discount, percent of the discounted price. */
  marginAfterPct: number;
  perUnitGivenAwayMinor: number;
  finalPriceMinor: number | null;
}
export interface ComposeConflictItem {
  id: string;
  title: string;
  method: "automatic" | "code";
  endsAt: string | null;
  scope: "these_products" | "whole_order" | "unknown";
  combines: boolean | null;
}
export type ComposeConflicts = { state: "checked"; items: ComposeConflictItem[]; more?: number; ids?: string[] } | { state: "not_checked" };
export interface ComposePrice {
  peaks: number | null;
  free: boolean;
  token: string | null;
  expiresAt: number | null;
}
export interface ComposePreview {
  type: "offer_preview";
  sessionId: string;
  title: string;
  subtitle: string;
  depthPercent: number;
  window: { startsAt: string | null; endsAt: string | null; durationHours: number; read: string | null };
  products: ComposePreviewProduct[];
  dropped: Array<{ id: string; title: string; detail: string }>;
  lines?: Record<string, string | string[] | null | undefined>;
  conditions?: string[];
  limits?: { deepestDiscountPct: number; lowestMarginPct: number };
  price: ComposePrice;
  shopifyConflicts?: ComposeConflicts;
}
export interface ComposeRefine {
  depth: { current: number; cap: number; options: number[] };
  window: { options: Array<{ hours: number; label: string }> };
  products: Array<{ id: string; title: string; included: boolean; sourceProductId?: string }>;
  editsLeft: number;
}
export type ComposeAnswer =
  | { kind: "ask"; sessionId: string; ask: string }
  | { kind: "choose"; sessionId: string; message: string; choose: Array<{ label: string; id: string; detail?: string }> }
  | { kind: "refused"; sessionId: string; code: string; message: string }
  | { kind: "preview"; sessionId: string; preview: ComposePreview; refine: ComposeRefine; notes?: string[] };

export interface ComposeBlockers {
  canDescribe: boolean;
  blockers: Array<{ code: string; sentence: string }>;
  checkFailed?: boolean;
}
export interface ComposeApproved {
  approved: true;
  charged?: boolean;
  peaks?: number | null;
  title?: string;
}

export interface ComposeRefineInput {
  sessionId: string;
  depthPercent?: number;
  durationHours?: number;
  excludeProductIds?: string[];
  restoreProductIds?: string[];
}

/** The ids of every store discount shown beside the preview: sent back at approval so a NEW overlap is caught. */
export function seenConflictIds(c: ComposeConflicts | undefined): string[] {
  return c?.state === "checked" ? (c.ids ?? c.items.map((i) => i.id)) : [];
}

/** What a clash is, in a line: "Winter sale (automatic, ends 31 Dec) is on these products". */
export function conflictLine(i: ComposeConflictItem): string {
  const scope = i.scope === "whole_order" ? "the whole order" : i.scope === "these_products" ? "these products" : "some of these products";
  const ends = i.endsAt ? `, ends ${new Date(i.endsAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "";
  const how = i.combines === true ? "adds to this offer" : i.combines === false ? "does not add to this offer: the better one applies" : "";
  return `${i.title} (${i.method === "code" ? "code" : "automatic"}${ends}) is on ${scope}${how ? ` and ${how}` : ""}.`;
}

/** The sentence for a refused call. The api's message is already the merchant's sentence; a few codes get a plainer lead. */
export function composeFailure(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429 && e.code === "CREDITS_EXHAUSTED") return "You have no Peaks left for this. Top up and try again.";
    if (e.status === 403) return "Only an owner or admin can do that.";
    return e.message || "That did not work. Check Running in a moment before you try again.";
  }
  return "That did not work. Check Running in a moment before you try again.";
}

/** The preview and refine cards an approval answered with when the numbers or the clashes changed (409 PREVIEW_CHANGED / CONFLICT_CHANGED), else null. */
export function previewFromError(e: unknown): { preview: ComposePreview; refine: ComposeRefine } | null {
  if (!(e instanceof ApiError) || (e.code !== "PREVIEW_CHANGED" && e.code !== "CONFLICT_CHANGED")) return null;
  const d = e.details as { preview?: ComposePreview; refine?: ComposeRefine } | undefined;
  return d?.preview && d.refine ? { preview: d.preview, refine: d.refine } : null;
}
