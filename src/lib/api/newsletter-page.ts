import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

/**
 * Client for the Newsletter page's three reads (Content > Newsletter). Types mirror `peakhour-api/src/v1/services/content/newsletter-page.ts`.
 * Free: the api calls no model and charges no Peaks. A figure nobody measured is null, never 0; a figure that cannot be counted yet comes with its reason in `notAvailable`.
 *
 *  GET /v1/content/newsletter/overview
 *  GET /v1/content/newsletter/coverage
 *  GET /v1/content/newsletter/issues/:id
 */
export interface NotAvailable {
  visits: string;
  leads: string;
  sales: string;
}

export interface LatestIssue {
  id: string;
  title: string;
  sentAt: string;
  readers: number | null;
  opened: number | null;
  openRate: number | null;
}

export interface UseAgainIssue {
  id: string;
  title: string;
  sentAt: string | null;
  adRating: number;
  why: string | null;
}

export interface NewsletterOverview {
  issues: { total: number; read: number; halfRead: number; unread: number; cannotRead: number; noWords: number };
  readPeaksEach: number | null;
  latest: LatestIssue | null;
  waiting: { ideaId: string; title: string; at: string } | null;
  useAgain: UseAgainIssue[];
  notAvailable: NotAvailable;
  /** True when there are more issues than the figures read: they then cover the newest issues only. */
  capped?: boolean;
}

export interface CoverageRow {
  key: string;
  name: string;
  issues: number;
  share: string | null;
  gap: boolean;
}

export interface NewsletterCoverage {
  read: number;
  topics: CoverageRow[];
  readers: CoverageRow[];
  words: Array<{ word: string; issues: number }>;
  bestAds: { count: number; issues: Array<{ id: string; title: string; adRating: number }> };
  writeNext: Array<{ title: string; reason: string }>;
  capped?: boolean;
}

export interface ReusedPost {
  channel: string;
  state: "posted" | "scheduled" | "waiting";
  at: string | null;
}

export interface IssueResults {
  readers: number | null;
  opened: number | null;
  openRate: number | null;
  reused: ReusedPost[];
  notAvailable: NotAvailable;
}

export const NEWSLETTER_OVERVIEW_KEY = ["newsletter-overview"] as const;
export const NEWSLETTER_COVERAGE_KEY = ["newsletter-coverage"] as const;

export function useNewsletterOverview() {
  return useQuery({ queryKey: NEWSLETTER_OVERVIEW_KEY, queryFn: () => api.get<NewsletterOverview>("/v1/content/newsletter/overview"), staleTime: 60_000 });
}

export function useNewsletterCoverage(enabled: boolean) {
  return useQuery({ queryKey: NEWSLETTER_COVERAGE_KEY, queryFn: () => api.get<NewsletterCoverage>("/v1/content/newsletter/coverage"), enabled, staleTime: 60_000 });
}

export function useIssueResults(id: string) {
  return useQuery({ queryKey: ["newsletter-issue-results", id], queryFn: () => api.get<IssueResults>(`/v1/content/newsletter/issues/${encodeURIComponent(id)}`), enabled: !!id, staleTime: 60_000 });
}

export type IssueFitBand = "green" | "amber" | "grey";
export interface IssueFit { channel: string; band: IssueFitBand; rationale: string }

/** How well one issue fits each connected channel: a free rules read (no model, nothing written). Never POST /recommend-platforms from this page. */
export function useIssueFit(id: string) {
  return useQuery({ queryKey: ["newsletter-issue-fit", id], queryFn: () => api.get<{ channels: IssueFit[] }>(`/v1/content/newsletter/issues/${encodeURIComponent(id)}/fit`), enabled: !!id, staleTime: 10 * 60_000, retry: false });
}
