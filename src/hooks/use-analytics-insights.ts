"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import type { OrdersMatched } from "@/lib/website-console";

// ── Types (mirror peakhour-api GET /v1/content/analytics-insights) ───────────
export interface Ga4Funnel {
  sessions: number;
  totalUsers: number;
  engagedSessions: number;
  engagementRatePct: number;
  conversions: number;
  eventCount: number;
}
export interface Ga4Channel {
  channel: string;
  sessions: number;
  conversions: number;
}
export interface Ga4Page {
  pagePath: string;
  views: number;
  engagementRatePct: number;
  conversions: number;
}
export interface Ga4TrendPoint {
  date: string;
  sessions: number;
  totalUsers: number;
  conversions: number;
  engagedSessions: number;
}
export interface Ga4TrendMetric {
  now: number;
  prev: number;
  deltaPct: number | null;
}
export type Ga4MovementKind = "surging" | "dropping" | "new" | "lost";
export interface Ga4Movement {
  kind: Ga4MovementKind;
  scope: "page" | "channel";
  entity: string;
  now: number;
  prev: number;
  deltaPct: number | null;
  detail: string;
}
export interface Ga4Digest {
  hasComparison: boolean;
  headline: string;
  trend: {
    sessions: Ga4TrendMetric;
    totalUsers: Ga4TrendMetric;
    conversions: Ga4TrendMetric;
    engagementRate: { now: number; prev: number; delta: number | null };
  };
  movements: Ga4Movement[];
}
export interface Ga4Compare {
  available: boolean;
  windowDays: number;
  /** The window before, when `available`. */
  funnel?: { sessions: number; totalUsers: number; engagedSessions: number; engagementRatePct: number; conversions: number };
  /** Sessions per channel in the window before. Absent on an api that predates it: callers show no change figure then, never zero. */
  channels?: Array<{ channel: string; sessions: number }>;
  /** True only when the earlier window has channel rows; false or absent means a channel missing from `channels` says nothing (never read it as 0). */
  channelsAvailable?: boolean;
  reason?: "no_earlier_data" | "read_failed";
}
export interface AnalyticsInsightsResponse {
  connected: boolean;
  configured: boolean;
  pending: boolean;
  isPaid: boolean;
  connectionId?: string;
  property?: string;
  period?: string;
  /** The window the figures cover, in days (the api's own choice among 7, 28, 30, 90). */
  windowDays?: number;
  /** The window before, only when `?compare=1` was asked and the property had days there. */
  compare?: Ga4Compare;
  /** Orders in the window and how many were matched to a visit; null when it could not be read. */
  ordersMatched?: OrdersMatched | null;
  funnel?: Ga4Funnel;
  // channels/trend/trendWindowDays are sent ONLY on the ready state — optional
  // so a consumer reading them in a pending/not-configured state can't crash.
  channels?: Ga4Channel[];
  trend?: Ga4TrendPoint[];
  trendWindowDays?: number;
  // pages/lockedPages are sent in every state.
  pages: Ga4Page[];
  lockedPages: number;
  digest?: Ga4Digest;
}

/** Query key prefix — exported so other pages can invalidate it. */
export const ANALYTICS_INSIGHTS_KEY = "analytics-insights";

/**
 * Whether the previous query's figures may stand in while this one loads: ONLY when nothing but the compare flag (the last key part) differs. A key that differs in
 * business, property or window must show no placeholder at all, or a switch would draw the other business's (or window's) Google Analytics figures as this one's.
 */
export function onlyCompareChanged(prev: readonly unknown[] | undefined, next: readonly unknown[]): boolean {
  if (!prev || prev.length !== next.length || prev.length === 0) return false;
  return prev.slice(0, -1).every((part, i) => part === next[i]);
}

/**
 * GA4 dashboard data for the active business — funnel + channels + top pages +
 * day-grain trend + week-over-week digest. Deterministic (no AI). `propertyId`
 * selects a specific GA4 property in a multi-property setup.
 */
export function useAnalyticsInsights(propertyId?: string, enabled = true, opts: { windowDays?: number; compare?: boolean } = {}) {
  const { business } = useAuth();
  const { windowDays, compare } = opts;
  const queryKey = [ANALYTICS_INSIGHTS_KEY, business?._id ?? "none", propertyId ?? "default", windowDays ?? "default", compare ? "compare" : "plain"];
  return useQuery({
    queryKey,
    queryFn: () => api.get<AnalyticsInsightsResponse>(`/v1/content/analytics-insights${analyticsQuery(propertyId, windowDays, compare)}`),
    enabled: enabled && Boolean(business?._id),
    refetchOnWindowFocus: false,
    // toggling the comparison keeps the figures on screen (no blank tile); any other key change (business, property, window) shows none
    placeholderData: (prev, prevQuery) => (prevQuery && onlyCompareChanged(prevQuery.queryKey, queryKey) ? prev : undefined),
  });
}

/** The query string: only what was asked, so a caller that asks for nothing sends the url it always did. */
export function analyticsQuery(propertyId?: string, windowDays?: number, compare?: boolean): string {
  const p = new URLSearchParams();
  if (propertyId) p.set("propertyId", propertyId);
  if (windowDays) p.set("window", String(windowDays));
  if (compare) p.set("compare", "1");
  const q = p.toString();
  return q ? `?${q}` : "";
}
