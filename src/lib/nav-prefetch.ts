import type { FetchInfiniteQueryOptions, FetchQueryOptions, QueryClient } from "@tanstack/react-query";
import { storefrontChatsOptions, waConversationsOptions, type ListView } from "@/lib/inbox-list-queries";
import { DEFAULT_STATUS_FILTER } from "@/lib/inbox-view";
import { deskViewFromParams, type ParamReader } from "@/lib/desk-list-params";
import { legacyInboxTarget } from "@/lib/inbox-routes";
import { GROWTH_HOME } from "@/lib/growth-v2-nav";
import { commerceStoresQuery } from "@/hooks/use-commerce-stores";
import { jobsListQuery } from "@/hooks/use-jobs";
import { growthV2HomeQuery } from "@/lib/api/growth-v2";
import { resolveWindow } from "@/components/console/window";
import { INTENT_DELAY_MS, createIntentScheduler, shouldSkipPrefetch, type PrefetchContext } from "@/lib/nav-intent-scheduler";
import {
  contentHubIntegrationsQuery,
  deskTagsQuery,
  asksQuery,
  integrationsListQuery,
  planIdeasQuery,
} from "@/lib/nav-queries";

/** The days the asks page reads before the merchant picks a window (the console's default window). */
const ASKS_DEFAULT_DAYS = resolveWindow({ get: () => null }).days;

/**
 * Prefetch on intent: a pointer resting on a nav link, keyboard focus on it, or
 * a finger touching it warms that destination's route code and its first
 * above-the-fold query, so the click lands on data that is already there.
 *
 * ★NOT ON EVERY LINK, NOT ON PAGE LOAD. Only the destinations in
 * {@link INTENT_QUERIES} fetch data, and only after {@link INTENT_DELAY_MS} of
 * intent, so a pointer sweeping down the sidebar fetches nothing. A repeat
 * hover inside the query's staleTime is a cache hit, not a request.
 *
 * ★THE QUERY OBJECTS ARE THE PAGES' OWN (lib/nav-queries.ts and the hooks they
 * come from), so key and fn cannot drift from what the page reads.
 *
 * Home (/dashboard/overview) is deliberately absent: its queries are inline in
 * the page, and its route code still prefetches.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyQuery = FetchQueryOptions<any, any, any, any> | FetchInfiniteQueryOptions<any, any, any, any, any>;

/**
 * The Conversations lane as an address asks for it: the default chip, no search, and the desk filters and topic the URL names
 * (`?assignee=`, `?tag=`, `?priority=`, `?topic=`), read by the parser ConversationsPane reads them with.
 * Must equal what ConversationsPane passes on mount; nav-prefetch.test.ts pins both.
 */
export function inboxViewFromParams(p: ParamReader): ListView {
  return { expiringOnly: false, status: DEFAULT_STATUS_FILTER, ...deskViewFromParams(p) };
}

/** The lane as it first renders on the bare link (no filter). */
export const INBOX_FIRST_VIEW: ListView = inboxViewFromParams(new URLSearchParams());

/** href -> the first query (or two) its page reads above the fold. */
export const INTENT_QUERIES: Record<string, (ctx: PrefetchContext, search: URLSearchParams) => AnyQuery[]> = {
  // ★THE LINK'S OWN ADDRESS PICKS THE VIEW. Inbox is Conversations only now (reviews are Presence's, asks have their own page), so it
  //  warms both lists under the filters the address names, and the tag chips. An old `?tab=` address is redirected by the page to
  //  another route, so it warms nothing here.
  "/dashboard/inbox": (c, search) =>
    c.businessId && !legacyInboxTarget(search.get("tab"))
      ? [waConversationsOptions(c.businessId, inboxViewFromParams(search)), storefrontChatsOptions(c.businessId, inboxViewFromParams(search)), deskTagsQuery(c.businessId)]
      : [],
  // the page reads asksQuery for its default window (28 days): warm that exact key, or the click starts a second read
  "/dashboard/inbox/asks": (c) => (c.orgId && c.businessId ? [asksQuery(c.orgId, c.businessId, ASKS_DEFAULT_DAYS)] : []),
  "/dashboard/content/create": (c) => (c.orgId && c.businessId ? [contentHubIntegrationsQuery(c.orgId, c.businessId)] : []),
  "/dashboard/content/plan": () => [planIdeasQuery],
  [GROWTH_HOME]: (c) => (c.businessId ? [growthV2HomeQuery(c.businessId)] : []),
  // The store list gates the whole commerce subtree behind a loading screen.
  "/dashboard/commerce": (c) => (c.businessId ? [commerceStoresQuery(c.businessId)] : []),
  "/dashboard/integrations": (c) => [integrationsListQuery(c.orgId, c.businessId)],
  "/dashboard/activity": () => [jobsListQuery("recent")],
};

/** The data half: warm every query registered for `href`. Never throws (a prefetch failure is silent). */
export function prefetchDestinationData(qc: QueryClient, href: string, ctx: PrefetchContext): void {
  if (!ctx.isAuthenticated) return;
  // the path picks the destination, the query string refines it (`/dashboard/inbox?assignee=mine` is the Inbox, filtered to yours)
  let url: URL;
  try {
    url = new URL(href, "http://intent.invalid");
  } catch {
    return;
  }
  const queries = INTENT_QUERIES[url.pathname.replace(/\/+$/, "")]?.(ctx, url.searchParams) ?? [];
  for (const q of queries) {
    // an infinite query (a paged list) warms its first page under the same key the page reads
    if ("initialPageParam" in q) void qc.prefetchInfiniteQuery(q as FetchInfiniteQueryOptions);
    else void qc.prefetchQuery(q);
  }
}

// The scheduler half lives in lib/nav-intent-scheduler.ts so the dashboard shell can hover-schedule without importing the query tables above.
export { INTENT_DELAY_MS, createIntentScheduler, shouldSkipPrefetch, type PrefetchContext };
