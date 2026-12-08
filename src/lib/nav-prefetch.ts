import type { FetchInfiniteQueryOptions, FetchQueryOptions, QueryClient } from "@tanstack/react-query";
import { storefrontChatsOptions, waConversationsOptions, type ListView } from "@/lib/inbox-list-queries";
import { DEFAULT_STATUS_FILTER } from "@/lib/inbox-view";
import { deskViewFromParams, type ParamReader } from "@/lib/desk-list-params";
import { legacyInboxTarget } from "@/lib/inbox-routes";
import { GROWTH_HOME } from "@/lib/growth-v2-nav";
import { commerceStoresQuery } from "@/hooks/use-commerce-stores";
import { jobsListQuery } from "@/hooks/use-jobs";
import { growthV2HomeQuery } from "@/lib/api/growth-v2";
import {
  contentHubIntegrationsQuery,
  deskTagsQuery,
  insightsQuery,
  integrationsListQuery,
  pipelineIdeasQuery,
} from "@/lib/nav-queries";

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

export const INTENT_DELAY_MS = 100;

export interface PrefetchContext {
  orgId: string | undefined;
  businessId: string | undefined;
  isAuthenticated: boolean;
}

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
  "/dashboard/inbox/asks": (c) => (c.orgId && c.businessId ? [insightsQuery(c.orgId, c.businessId)] : []),
  "/dashboard/content/create": () => [contentHubIntegrationsQuery],
  "/dashboard/content/plan": () => [pipelineIdeasQuery],
  [GROWTH_HOME]: (c) => (c.businessId ? [growthV2HomeQuery(c.businessId)] : []),
  // The store list gates the whole commerce subtree behind a loading screen.
  "/dashboard/commerce": (c) => (c.businessId ? [commerceStoresQuery(c.businessId)] : []),
  "/dashboard/integrations": (c) => [integrationsListQuery(c.orgId, c.businessId)],
  "/dashboard/activity": () => [jobsListQuery("recent")],
};

interface ConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
}

/** True on Data Saver or a 2g link, where a speculative request costs the user. */
export function shouldSkipPrefetch(
  connection: ConnectionLike | undefined = (typeof navigator !== "undefined"
    ? (navigator as Navigator & { connection?: ConnectionLike }).connection
    : undefined),
): boolean {
  if (!connection) return false;
  return connection.saveData === true || connection.effectiveType === "2g" || connection.effectiveType === "slow-2g";
}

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

/**
 * Debounce per href. `schedule` starts (or restarts) the timer; `cancel` clears
 * it when intent ends (pointer left, focus moved on). `skip` is read when the
 * timer fires, so a connection that degrades mid-hover is honoured.
 */
export function createIntentScheduler(
  run: (href: string) => void,
  skip: () => boolean = () => shouldSkipPrefetch(),
  delayMs = INTENT_DELAY_MS,
) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  return {
    schedule(href: string) {
      const prior = timers.get(href);
      if (prior) clearTimeout(prior);
      timers.set(
        href,
        setTimeout(() => {
          timers.delete(href);
          if (!skip()) run(href);
        }, delayMs),
      );
    },
    cancel(href: string) {
      const t = timers.get(href);
      if (t) clearTimeout(t);
      timers.delete(href);
    },
  };
}
