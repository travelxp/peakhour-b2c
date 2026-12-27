"use client";

import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, newActionKey } from "@/lib/api";
import type { PageBlock, MarketingPageSeo } from "@/lib/marketing-pages";

// ── Types (mirror the /v1/content/web-pages API) ─────────────────────────────

export interface WebPageTaxonomy {
  industry?: string;
  persona?: string;
  pillar?: string;
}

export interface WebPageAiTrace {
  generated?: boolean;
  groundingVerified?: boolean;
}

/** The authored page carried on a cnt_drafts.webPage draft. `blocks` is present
 *  only on the single-draft detail fetch (the list omits it — it's heavy). */
export interface WebPageContent {
  slug: string;
  locale: string;
  kind: string;
  name?: string;
  taxonomy?: WebPageTaxonomy;
  seo?: MarketingPageSeo;
  ai?: WebPageAiTrace;
  blocks?: PageBlock[];
}

export interface WebPageLastPublishError {
  code: string;
  message?: string;
  at?: string;
}

export interface WebPageDraft {
  _id: string;
  title?: string;
  webPage: WebPageContent;
  sourceMetadata?: {
    groundingUnsupportedClaims?: string[];
    lastPublishError?: WebPageLastPublishError;
    /** The reason a person gave when they sent the page back. */
    rejectedReason?: string;
    /** The free rewrite after a send back: where it stands and, when it failed, why. */
    freeRewrite?: { status?: "queued" | "done" | "failed"; reason?: string };
  };
  createdAt?: string;
  updatedAt?: string;
}

/** The tabs on Web pages. */
export type WebPageTab = "needs-you" | "published" | "sent-back" | "all";
export type WebPageCheck = "passed" | "needs_look";

export interface WebPageCounts {
  needsYou: number;
  published: number;
  sentBack: number;
  all: number;
}

/** A row of the tabbed list. `state` is on the "all" answer; the single-state answers leave it out (the tab says it). `expectedClicks` is null while no source for it exists. */
export interface WebPageListRow extends WebPageDraft {
  state?: "needs-you" | "published" | "sent-back" | null;
  publishedAt?: string;
  visits?: number | null;
  expectedClicks?: number | null;
}

export interface WebPageList {
  rows: WebPageListRow[];
  total: number;
  skip: number;
  limit: number;
  expectedClicksUnavailable?: "not_enough_data";
}

export interface GenerateOutcome {
  slug: string | null;
  draftId?: string;
  kind?: string;
  previewName?: string;
  groundingVerified?: boolean;
  unsupportedClaims?: string[];
  skippedReason?: string;
  error?: string;
  /**
   * True when this REWROTE a draft already waiting for review rather than
   * adding one — generation is idempotent per slug.
   *
   * ★THE REVIEW QUEUE DOES NOT GROW IN THIS CASE, which is why the flag has to
   * reach the UI. Reporting a rewrite as "Created 1 page for review" left the
   * owner watching a list that had not moved, with no way to tell that from a
   * failure. Absent on an older api: treated as a create, which is what the
   * client assumed for every outcome before this existed.
   */
  replaced?: boolean;
}

export interface GenerateResult {
  businessId: string;
  groundingSource: "platform_catalog" | "business_profile" | "empty";
  outcomes: GenerateOutcome[];
}

/** A page target the owner supplies from the b2c segment picker. Mirrors the subset
 *  of the API's zSegment the UI sends; the server derives/defaults the rest. */
export interface GenerateSegmentInput {
  industry: string;
  industryLabel: string;
  segmentSummary?: string;
  /** Optional audience refinement → slug `for/<industry>/<persona>`, sector_persona kind. */
  persona?: string;
  personaLabel?: string;
  /** Where the page's calls-to-action point (absolute http(s):// or a /path). */
  ctaHref?: string;
}

export interface PublishResult {
  pageId: string;
  slug: string;
  locale: string;
  created: boolean;
  version: number;
}

// ── Query keys ───────────────────────────────────────────────────────────────

export const webPagesKeys = {
  all: ["web-pages"] as const,
  counts: (q: string, check: WebPageCheck | "") => ["web-pages", "counts", q, check] as const,
  list: (tab: WebPageTab, q: string, check: WebPageCheck | "") => ["web-pages", "list", tab, q, check] as const,
  detail: (id: string) => ["web-pages", "detail", id] as const,
};

// ── Hooks ──────────────────────────────────────────────────────────────────

/** The numbers on the tabs, for the same search and filter as the list so a tab's number is its list's total (`GET /v1/content/web-pages/counts`). */
export function useWebPageCounts(q = "", check: WebPageCheck | "" = "") {
  return useQuery({
    queryKey: webPagesKeys.counts(q, check),
    queryFn: () => api.get<WebPageCounts>("/v1/content/web-pages/counts", { ...(q ? { q } : {}), ...(check ? { check } : {}) }),
    placeholderData: (prev) => prev,
  });
}

/** Kept rows are for the same tab only. Exported for its test. */
export function keepForSameTab<T>(tab: WebPageTab, prevKey: readonly unknown[] | undefined, prev: T | undefined): T | undefined {
  return prevKey?.[2] === tab ? prev : undefined;
}

const TAB_PATH: Record<WebPageTab, string> = { "needs-you": "pending", published: "published", "sent-back": "sent-back", all: "all" };

/** One tab's pages, filtered by the search box and the check filter, on the server. Loads a page at a time (`fetchNextPage` is Load more). */
export function useWebPageList(tab: WebPageTab, q: string, check: WebPageCheck | "", limit = 20) {
  return useInfiniteQuery({
    queryKey: webPagesKeys.list(tab, q, check),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.get<WebPageList>(`/v1/content/web-pages/${TAB_PATH[tab]}`, { limit: String(limit), skip: String(pageParam), ...(q ? { q } : {}), ...(check ? { check } : {}) }),
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.rows.length, 0);
      return last.rows.length > 0 && loaded < last.total ? loaded : undefined;
    },
    // old rows stay while a search or filter refetches on the SAME tab; a tab switch shows loading, never the old tab's rows under the new label
    placeholderData: (prev, prevQuery) => keepForSameTab(tab, prevQuery?.queryKey, prev),
  });
}

/** One draft in full (incl. blocks) for the review/preview screen. */
export function useWebPageDraft(id: string | null | undefined) {
  return useQuery({
    queryKey: id ? webPagesKeys.detail(id) : ["web-pages", "detail", "__noop__"],
    queryFn: () => api.get<WebPageDraft>(`/v1/content/web-pages/${id}`),
    enabled: !!id,
  });
}

/** POST /generate — compose new pages. Omit segments → the platform org uses its
 *  seed segments; a customer must supply its own. */
export function useGenerateWebPages() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body?: { segments?: GenerateSegmentInput[]; dryRun?: boolean }) =>
      api.post<GenerateResult>("/v1/content/web-pages/generate", body ?? {}, newActionKey()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: webPagesKeys.all }),
  });
}

/** POST /:id/approve — approve → publish live. */
export function useApproveWebPage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<PublishResult>(`/v1/content/web-pages/${id}/approve`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: webPagesKeys.all }),
  });
}

/** POST /:id/reject — send a page back (it won't be published). */
export function useRejectWebPage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      api.post<{ draftId: string; rewrite?: string }>(`/v1/content/web-pages/${id}/reject`, reason ? { reason } : {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: webPagesKeys.all }),
  });
}
