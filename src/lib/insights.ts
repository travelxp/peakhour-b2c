/**
 * Inbox -> Insights ("What customers are telling you"): the rules of the tab.
 *
 * The rows, counts, trend and next step are the api's (`GET /v1/insights`, Contract C of the Store Assistant programme). This file decides
 * only how they are filtered, labelled and linked. The client never re-derives what the api decided (which asks are shown, which are
 * quiet, what counts as needing action).
 */
import { adminUrl } from "@/lib/demand-insights";

export type InsightType = "product_demand" | "missing_product_info" | "missing_store_info" | "purchase_concern" | "support_issue" | "top_question";
export type InsightTrend = "new" | "up" | "down" | "flat";
export type InsightNextKind = "knowledge" | "product" | "add_product" | "products" | "admin" | "conversations" | "none";
export type InsightCauseKind = "missing_store_info" | "missing_product_info" | "not_in_catalog" | "integration_limit";

export interface InsightNextStep {
  label: string;
  kind: InsightNextKind;
  adminPath?: string;
  /** kind "admin" with `/settings`: which section to open once there. */
  where?: string;
}

export interface Insight {
  key: string;
  type: InsightType;
  title: string;
  count: number;
  shopperDays: number;
  trend: InsightTrend;
  why: string;
  summary?: string;
  nextStep: InsightNextStep;
  secondStep?: InsightNextStep;
  cause?: { kind: InsightCauseKind; reason: string };
  impact?: { basis: "conversations" | "asks"; customers?: number; asks: number; line: string };
  conversations?: { count: number; linkable: boolean; reason?: string };
  priority?: { blocked: boolean; top: boolean };
  /** False when Dismiss would fail for this row: no Dismiss is drawn. */
  dismissible: boolean;
  status: "open" | "closed" | "dismissed";
  closedNote?: string;
  evidence: { available: number; expired: number };
  surfaces: string[];
  lastAskedAt: string;
  /** Inbox asks: up to 3 short customer quotes (the api scrubbed them), newest first. */
  quotes?: Array<{ text: string; surface: string }>;
  /** Inbox asks: of `of` asks the api measured, how many the assistant answered itself. */
  answered?: { count: number; of: number };
  /** Inbox asks: asks by surface. */
  whereCounts?: Record<string, number>;
  /** Inbox asks: the store's product pages the conversations had shown, with the admin path to fix each. */
  productPages?: Array<{ title: string; adminPath: string | null }>;
  /** Inbox asks: a store-information topic's open Knowledge request, the one the answer is written to. */
  knowledgeRequestId?: string;
}

export interface InsightsResponse {
  windowDays: number;
  since: string;
  needsAction: number;
  counts: Record<Exclude<InsightType, "missing_store_info">, number>;
  /** Questions shoppers asked that the assistant could not answer: Knowledge's own count, drawn as ONE row that opens Knowledge. Never dismissed here. */
  knowledgeGaps: { count: number; dismissible: false; leftover?: number };
  quietCount: number;
  items: Insight[];
  topPriorities?: string[];
  assistantMistakes?: { count: number; line: string | null };
  results?: unknown;
}

export const INSIGHT_TYPES: readonly InsightType[] = ["product_demand", "missing_product_info", "purchase_concern", "support_issue", "top_question"];

/** The types a merchant can act on: a gap to fill. The api's `needsAction` counts open items of these. */
export const ACTIONABLE_TYPES: readonly InsightType[] = ["product_demand", "missing_product_info"];

export const TYPE_LABEL: Record<InsightType, string> = {
  product_demand: "Product demand",
  missing_product_info: "Missing product info",
  missing_store_info: "Missing store info",
  purchase_concern: "Purchase concern",
  support_issue: "Support issue",
  top_question: "Top question",
};

/** The badge for an item's type; a type this page does not know (the api may add one) is named plainly, never undefined. */
export const typeLabel = (type: string): string => (TYPE_LABEL as Record<string, string | undefined>)[type] ?? "Insight";

// -- the filter chips (`?type=`) ---------------------------------------------------------------------------------------

export type InsightFilter = "needs_action" | "product_demand" | "missing_info" | "purchase_concern" | "support_issue" | "top_question";

export const INSIGHT_FILTERS: readonly { value: InsightFilter; label: string }[] = [
  { value: "needs_action", label: "Needs action" },
  { value: "product_demand", label: "Product demand" },
  { value: "missing_info", label: "Missing info" },
  { value: "purchase_concern", label: "Purchase concerns" },
  { value: "support_issue", label: "Support issues" },
  { value: "top_question", label: "Top questions" },
];

export const DEFAULT_INSIGHT_FILTER: InsightFilter = "needs_action";

/**
 * Which chip a `?type=` value asks for. The api's own type names are accepted too (a link from the
 * Shopify app names `product_demand`), and `missing_product_info` / `missing_store_info` both land on "Missing info". Anything else is
 * the default, never an error: a stale link must not leave the tab with no chip selected.
 */
export function insightFilterFromParam(value: string | null | undefined): InsightFilter {
  switch (value) {
    case "product_demand":
    case "purchase_concern":
    case "support_issue":
    case "top_question":
      return value;
    case "missing_info":
    case "missing_product_info":
    case "missing_store_info":
      // a link from before AX-A6 names the retired type: it lands on Missing info, where the knowledge-gap row sits
      return "missing_info";
    default:
      return DEFAULT_INSIGHT_FILTER;
  }
}

/** The chip for the address: `?tab=questions` with no `?type=` is the old Questions lane, which is now Insights narrowed to missing info. */
export function insightFilterFromSearch(tab: string | null | undefined, type: string | null | undefined): InsightFilter {
  if (tab === "questions" && !type) return LEGACY_QUESTIONS_FILTER;
  return insightFilterFromParam(type);
}

function inFilter(item: Insight, f: InsightFilter): boolean {
  switch (f) {
    case "needs_action":
      return ACTIONABLE_TYPES.includes(item.type);
    case "missing_info":
      return item.type === "missing_product_info";
    default:
      return item.type === f;
  }
}

/** The open items a chip shows, in the api's order (needs-action first, then by count). Closed and dismissed items are never in a chip. */
export function itemsForFilter(items: readonly Insight[], f: InsightFilter): Insight[] {
  return items.filter((i) => i.status === "open" && inFilter(i, f));
}

/** The items under "Dismissed": ones the merchant set aside, which come back by themselves only when their count at least doubles (SA-10 gives them a Restore). */
export function dismissedItems(items: readonly Insight[]): Insight[] {
  return items.filter((i) => i.status === "dismissed");
}

/** The items under "Recently fixed": closed ones, whatever the chip. */
export function closedItems(items: readonly Insight[]): Insight[] {
  return items.filter((i) => i.status === "closed");
}

/** The number on a chip: the open items it would show. "Needs action" shows the api's own `needsAction` when it has one. */
export function chipCount(data: Pick<InsightsResponse, "items" | "needsAction">, f: InsightFilter): number {
  if (f === "needs_action" && Number.isFinite(data.needsAction)) return data.needsAction;
  return itemsForFilter(data.items, f).length;
}

// -- the tab (`?tab=`) -------------------------------------------------------------------------------------------------

/** `?tab=questions` was the old lane. It lands on Insights, filtered to missing info, so a saved link stays alive. */
export const LEGACY_QUESTIONS_FILTER: InsightFilter = "missing_info";

/** The address of Insights, optionally on one chip. The default chip is left out of the address. */
export function insightsHref(filter: InsightFilter = DEFAULT_INSIGHT_FILTER): string {
  return filter === DEFAULT_INSIGHT_FILTER ? "/dashboard/inbox/asks" : `/dashboard/inbox/asks?type=${filter}`;
}


// -- the conversation filter (`?topic=`) -------------------------------------------------------------------------------

/** "See conversations": the Conversations lane narrowed to one insight. */
export function conversationsHref(key: string): string {
  return `/dashboard/inbox?tab=conversations&topic=${encodeURIComponent(key)}`;
}

/** The page's own query string with the topic written in or removed (the other keys, such as `tab`, are kept). */
export function searchWithTopic(current: string, topic: string | null): string {
  const search = new URLSearchParams(current);
  search.delete("topic");
  if (topic) search.set("topic", topic);
  return search.toString();
}

/** How many of an insight's conversations have aged out of the retention window, said plainly; null when none have. */
export function expiredNote(expired: number): string | null {
  if (!Number.isFinite(expired) || expired <= 0) return null;
  return expired === 1 ? "1 conversation has aged out and is no longer kept." : `${expired} conversations have aged out and are no longer kept.`;
}

// -- lines on a card ---------------------------------------------------------------------------------------------------

/** "Asked 14 times on 6 shopper-days, last 30 days". Shopper-days, not people: the same shopper on two days counts twice. */
export function countLine(item: Pick<Insight, "count" | "shopperDays">, windowDays: number): string {
  const asks = item.count === 1 ? "Asked once" : `Asked ${item.count} times`;
  const days = item.shopperDays === 1 ? "on 1 shopper-day" : `on ${item.shopperDays} shopper-days`;
  return `${asks} ${days}, last ${windowDays} days`;
}

export function trendText(trend: InsightTrend): string | null {
  switch (trend) {
    case "new":
      return "New";
    case "up":
      return "Up on the period before";
    case "down":
      return "Down on the period before";
    default:
      return null;
  }
}

const SURFACE_NAMES: Record<string, string> = { storefront: "Website chat", whatsapp: "WhatsApp", woocommerce: "WooCommerce", messenger: "Messenger", instagram: "Instagram" };

/** "Storefront chat, WhatsApp"; a surface this tab has no name for is left out rather than shown raw. */
export function surfacesLine(surfaces: readonly string[]): string {
  return surfaces
    .map((s) => SURFACE_NAMES[s])
    .filter((s): s is string => Boolean(s))
    .join(", ");
}

// -- the primary action ------------------------------------------------------------------------------------------------

export type InsightAction =
  /** Open the Knowledge base, or the Shopify admin (allow-listed path, built from the store's own handle). */
  | { kind: "link"; label: string; href: string; external: boolean }
  /** Narrow the Conversations lane to this insight. */
  | { kind: "conversations"; label: string; href: string }
  | { kind: "none" };

export const KNOWLEDGE_HREF = "/dashboard/commerce/assistant?tab=knowledge";
/** The questions the assistant told shoppers it would check: the Shopper assistant's Left to confirm tab. */
export const LEFT_TO_CONFIRM_HREF = "/dashboard/commerce/assistant?tab=confirm";

/**
 * What the primary button does, from `nextStep.kind`. A KIND THAT CANNOT BE HONOURED IS NO BUTTON, never a dead one: a product kind
 * whose path is outside the allow-list or whose store is not known shows the step as text.
 */
export function actionFor(item: Pick<Insight, "key" | "nextStep">, shop: string | null | undefined): InsightAction {
  const s = item.nextStep;
  switch (s.kind) {
    case "knowledge":
      return { kind: "link", label: s.label, href: KNOWLEDGE_HREF, external: false };
    case "product":
    case "add_product":
    case "products":
    case "admin": {
      // adminUrl is the allow-list: the store handle must be a myshopify.com one and the path one the api builds
      const href = adminUrl(shop, s.adminPath);
      return href ? { kind: "link", label: s.label, href, external: true } : { kind: "none" };
    }
    case "conversations":
      return { kind: "conversations", label: s.label, href: conversationsHref(item.key) };
    default:
      return { kind: "none" };
  }
}

/** The second option, with the same rules as the first. The api's only second step is "Read the conversations": the pane draws it as its one See conversations button (same list), not as words. */
export function secondActionFor(item: Pick<Insight, "key" | "secondStep">, shop: string | null | undefined): InsightAction {
  return item.secondStep ? actionFor({ key: item.key, nextStep: item.secondStep }, shop) : { kind: "none" };
}

/** What each cause is called on a card. */
export const CAUSE_LABEL: Record<InsightCauseKind, string> = {
  missing_store_info: "Missing store info",
  missing_product_info: "Missing product info",
  not_in_catalog: "Not in your catalog",
  integration_limit: "A limit of the assistant",
};

/**
 * The impact line. The api says whether it counted customers (by conversation) or only asks, and prints which; an older api that says neither falls
 * back to the asks-and-shopper-days line it always had.
 */
export function impactLine(item: Pick<Insight, "count" | "shopperDays" | "impact">, windowDays: number): string {
  return item.impact?.line ? `${item.impact.line}, last ${windowDays} days` : countLine(item, windowDays);
}

/**
 * Whether "See conversations" can be a link. The api says (an item built from logged questions has no conversation to open); an older api says nothing, and the
 * link is drawn as it always was.
 */
export function conversationsLinkable(item: Pick<Insight, "conversations">): { linkable: boolean; reason: string | null } {
  const c = item.conversations;
  if (!c) return { linkable: true, reason: null };
  return c.linkable ? { linkable: true, reason: null } : { linkable: false, reason: c.reason ?? "There is no conversation to open for this." };
}

/**
 * The ONE row for questions shoppers asked that the assistant could not answer (api `knowledgeGaps`): "N questions to answer", opening Knowledge. Null for
 * none or an api that does not send it. It is not an item: it has no Dismiss (a question is dismissed on Knowledge) and carries no question text.
 */
export function knowledgeGapsRow(data: Pick<InsightsResponse, "knowledgeGaps">, more = false): { label: string; href: string } | null {
  const n = data.knowledgeGaps?.count;
  if (!Number.isInteger(n) || (n as number) <= 0) return null;
  // `more`: the page already lists topics for some of the questions, so this row is the rest
  return { label: n === 1 ? `1${more ? " more" : ""} question to answer` : `${n}${more ? " more" : ""} questions to answer`, href: LEFT_TO_CONFIRM_HREF };
}

/**
 * Whether a chip shows the knowledge-gap row: ONLY the default view, "Needs action". The api's `needsAction` (that chip's number) counts the row once, and no other
 * chip's number does, so a chip never counts a row it does not show and Missing info's number is its items. The Shopify page draws it on its All view alone, the same rule.
 */
export const showsKnowledgeGaps = (f: InsightFilter): boolean => f === "needs_action";

/** Whether Dismiss is drawn: the api says (false for a row whose Dismiss would fail). */
export const canDismiss = (item: Pick<Insight, "dismissible">): boolean => item.dismissible !== false;

/** The (at most three) open items the api ranked first, in its order. */
export function topPriorityItems(data: Pick<InsightsResponse, "items" | "topPriorities">): Insight[] {
  const keys = [...new Set(data.topPriorities ?? [])].slice(0, 3);
  return keys.map((k) => data.items.find((i) => i.key === k && i.status === "open")).filter((i): i is Insight => Boolean(i));
}

// -- the read ----------------------------------------------------------------------------------------------------------

/** What the tab can be showing. A failed read is its own state: it must never read as "nothing needs your attention". */
export type InsightsState =
  | { kind: "loading" }
  /** Nothing has been asked (the read is disabled until a business is pinned): no skeleton, which would spin for ever, and no claim. */
  | { kind: "waiting" }
  | { kind: "error" }
  | { kind: "no-assistant" }
  | { kind: "empty"; data: InsightsResponse }
  | { kind: "ready"; data: InsightsResponse };

/** Whether an answer has the shape the tab draws. Anything else is a failed read (an older api answers something else entirely). */
export function isInsightsResponse(v: unknown): v is InsightsResponse {
  const d = v as Partial<InsightsResponse> | null;
  return !!d && typeof d === "object" && Array.isArray(d.items) && typeof d.windowDays === "number" && typeof d.needsAction === "number";
}

/**
 * A business with no assistant is its own state, not an error. The api names it (`NO_ASSISTANT`, or `NO_STORE` as the demand read did).
 * A BARE 404 IS NOT THAT: an api that has not shipped the route answers 404 too, and "set up your assistant" would be a false
 * instruction. It reads as a failed load.
 */
export function stateOfError(err: unknown): InsightsState {
  const e = err as { status?: unknown; code?: unknown } | null;
  return e && e.status === 404 && (e.code === "NO_ASSISTANT" || e.code === "NO_STORE") ? { kind: "no-assistant" } : { kind: "error" };
}

export function insightsState(q: { isPending: boolean; isError: boolean; error: unknown; data: unknown; fetchStatus?: "fetching" | "paused" | "idle" }): InsightsState {
  // a failed read is an error even when an older answer is cached behind it only if there is no answer to show
  if (q.isError && !isInsightsResponse(q.data)) return stateOfError(q.error);
  if (q.isPending) {
    // react-query v5: a DISABLED query is pending and idle (nothing in flight, nothing coming); a PAUSED one (offline) never resolves
    if (q.fetchStatus === "idle") return { kind: "waiting" };
    if (q.fetchStatus === "paused") return { kind: "error" };
    return { kind: "loading" };
  }
  if (!isInsightsResponse(q.data)) return { kind: "error" };
  // "empty" means nothing to show on ANY chip: no item at all, not merely none on the chip in view
  return q.data.items.length === 0 && !knowledgeGapsRow(q.data) ? { kind: "empty", data: q.data } : { kind: "ready", data: q.data };
}

/** The Shopify store the admin links open: the business's primary Shopify store, else its first. Null when it has none (no admin link is drawn). */
export function shopOf(stores: readonly { platform: string; shopDomain: string; primary: boolean }[] | undefined): string | null {
  const shopify = (stores ?? []).filter((s) => s.platform === "shopify");
  return (shopify.find((s) => s.primary) ?? shopify[0])?.shopDomain ?? null;
}

/** ★ONE RULE for "needs an answer": an open topic of an actionable type, or an open store-information topic that has its Knowledge request (it is answered there). The Needs chip and the badge both use it. */
export const needsAnswer = (i: Pick<Insight, "status" | "type" | "knowledgeRequestId">): boolean =>
  i.status === "open" && (ACTIONABLE_TYPES.includes(i.type) || (i.type === "missing_store_info" && Boolean(i.knowledgeRequestId)));

/** The Knowledge row's count once the topics listed for some of its questions are taken off (the same subtraction the page makes). */
export function leftoverGaps(data: Pick<InsightsResponse, "items" | "knowledgeGaps">): number {
  // the api counts it (the chats and requests the listed topics already carry); the subtraction below is only for an older api that does not send it
  const sent = data.knowledgeGaps?.leftover;
  if (typeof sent === "number" && Number.isFinite(sent)) return Math.max(0, Math.trunc(sent));
  const listed = data.items.filter((i) => i.type === "missing_store_info" && i.status === "open" && Boolean(i.knowledgeRequestId)).length;
  return Math.max(0, (data.knowledgeGaps?.count ?? 0) - listed);
}

/**
 * The number on the Inbox tab: the topics the Needs chip lists, plus ONE for the Knowledge row when questions are left that have no topic. Computed from the same items the chip lists with
 * {@link needsAnswer}, so the badge and the chip can never differ. Zero, a failed read and a read in flight all show no badge.
 */
export function insightsBadge(data: unknown): number {
  if (!isInsightsResponse(data)) return 0;
  return data.items.filter(needsAnswer).length + (leftoverGaps(data) > 0 ? 1 : 0);
}
