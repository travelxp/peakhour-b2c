"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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

export interface PendingWebPages {
  rows: WebPageDraft[];
  total: number;
  skip: number;
  limit: number;
}

/** The two history lists: pages that went live, and pages a person sent back. */
export type WebPageHistoryKind = "published" | "sent-back";

export interface WebPageHistoryRow extends WebPageDraft {
  publishedAt?: string;
  /** Visits to the page; null on every row today because nothing counts them (see `visitsUnavailable`). */
  visits: number | null;
}

export interface WebPageHistory {
  rows: WebPageHistoryRow[];
  total: number;
  skip: number;
  limit: number;
  /** Why `visits` is null on every row. */
  visitsUnavailable?: "not_measured";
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
  pending: () => ["web-pages", "pending"] as const,
  history: (kind: WebPageHistoryKind) => ["web-pages", "history", kind] as const,
  counts: (q: string, check: WebPageCheck | "") => ["web-pages", "counts", q, check] as const,
  list: (tab: WebPageTab, q: string, check: WebPageCheck | "") => ["web-pages", "list", tab, q, check] as const,
  detail: (id: string) => ["web-pages", "detail", id] as const,
};

// ── Hooks ──────────────────────────────────────────────────────────────────

/** The caller's own review queue — pages waiting to be approved or sent back.
 *  Fetches the API's max page (50); the UI shows a "showing first N" note if the
 *  business somehow has more pending than that (they clear as they're actioned). */
export function usePendingWebPages(limit = 50) {
  return useQuery({
    queryKey: webPagesKeys.pending(),
    queryFn: () => api.get<PendingWebPages>("/v1/content/web-pages/pending", { limit: String(limit) }),
  });
}

/** The numbers on the tabs, for the same search and filter as the list so a tab's number is its list's total (`GET /v1/content/web-pages/counts`). */
export function useWebPageCounts(q = "", check: WebPageCheck | "" = "") {
  return useQuery({
    queryKey: webPagesKeys.counts(q, check),
    queryFn: () => api.get<WebPageCounts>("/v1/content/web-pages/counts", { ...(q ? { q } : {}), ...(check ? { check } : {}) }),
    placeholderData: (prev) => prev,
  });
}

const TAB_PATH: Record<WebPageTab, string> = { "needs-you": "pending", published: "published", "sent-back": "sent-back", all: "all" };

/** One tab's pages, filtered by the search box and the check filter, on the server (so the page count stays right past one page). */
export function useWebPageList(tab: WebPageTab, q: string, check: WebPageCheck | "", limit = 50) {
  return useQuery({
    queryKey: webPagesKeys.list(tab, q, check),
    queryFn: () => api.get<WebPageList>(`/v1/content/web-pages/${TAB_PATH[tab]}`, { limit: String(limit), ...(q ? { q } : {}), ...(check ? { check } : {}) }),
    placeholderData: (prev) => prev,
  });
}

/** Published or sent-back pages, newest first (`GET /v1/content/web-pages/published|sent-back`). */
export function useWebPageHistory(kind: WebPageHistoryKind, limit = 20) {
  return useQuery({
    queryKey: webPagesKeys.history(kind),
    queryFn: () => api.get<WebPageHistory>(`/v1/content/web-pages/${kind}`, { limit: String(limit) }),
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
      api.post(`/v1/content/web-pages/${id}/reject`, reason ? { reason } : {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: webPagesKeys.all }),
  });
}
