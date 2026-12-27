/**
 * Wire types and calls for Do next / Needs you, Peakhour recommends and Setup (lane HOME). They mirror peakhour-api
 * `services/business/do-next/types.ts`, `do-next/ideas.ts`, `home-setup.ts` and the tile additions in `home-tiles.ts`.
 */
import { api } from "@/lib/api";
import type { WirePillar } from "@/lib/api/console-home";

export type DoNextClass = "c" | "a" | "s";
export type DoNextView = "home" | "content" | "presence";
export type DoNextSourceId = "approvals" | "fixes" | "inbox" | "leads" | "comments" | "reviews" | "growth" | "suggestions" | "presence" | "gaps";

export interface DoNextJobWire {
  key: string;
  cls: DoNextClass;
  level: 1 | 2 | 3 | 4;
  /** The Shopify app's four levels, settled by the api for every job. */
  workLevel?: "urgent" | "high" | "quick" | "recommended";
  pillar: WirePillar;
  icon: string;
  title: string;
  meta?: string;
  since: string | null;
  due: string | null;
  dueLabel?: "Expires" | "Reply by" | "Access ends";
  href: string;
  verb: string;
  count?: number;
  ids?: string[];
  atLeast?: true;
  /** The place a row is about, set only when the business has several (Presence rows). */
  place?: string;
}

export interface DoNextWire {
  jobs: DoNextJobWire[];
  total: number | null;
  failed: DoNextSourceId[];
  hidden: { later: number; ignored: number };
  generatedAt: string;
}

export const getDoNext = (view: DoNextView) => api.get<DoNextWire>("/v1/do-next", { view });

export type JobAction = "later" | "ignore" | "clear";
export const setJobState = (key: string, action: JobAction) => api.post<{ key: string; laterUntil: string | null; ignored: boolean }>("/v1/do-next/state", { key, action });

export interface HomeIdeaWire {
  key: string;
  title: string;
  evidence: string;
  facts: string[];
  button: { label: string; peaks: number | null; href: string };
  source: "season" | "questions" | "results" | "start" | "sales" | "stock" | "interest";
}
export type IdeaReason = "already_done" | "not_for_us" | "not_now";

/** What would bring more ideas. Shown only while there are none. */
export interface IdeaUnlockWire { key: "country" | "store"; title: string; line: string; href: string; verb: string }
/** `watching` and `unlock` are optional: an older api omits them. */
export interface HomeIdeasWire { ideas: HomeIdeaWire[]; generatedAt: string; watching?: string[]; unlock?: IdeaUnlockWire[]; /** Names of reads that failed. */ failed?: string[] }

export const getHomeIdeas = () => api.get<HomeIdeasWire>("/v1/do-next/ideas");
export const postIdeasShown = (keys: string[]) => api.post<Record<string, never>>("/v1/do-next/ideas/shown", { keys });
export const setIdeaState = (key: string, action: "ignore" | "open" | "clear" | "later", reason?: IdeaReason) => api.post<Record<string, never>>("/v1/do-next/ideas/state", { key, action, ...(reason ? { reason } : {}) });

export interface HomeSetupWire {
  steps: Array<{ key: "store" | "accounts" | "leadform" | "limits" | "team"; done: boolean | null; relevant: boolean }>;
  doneCount: number;
  relevantCount: number;
  accountsConnected: boolean | null;
  generatedAt: string;
}
export const getHomeSetup = () => api.get<HomeSetupWire>("/v1/home/setup");

export interface DailySeriesBlock { now: number | null; prev: number | null }
export interface HomeTilesV2 {
  orders?: DailySeriesBlock;
  avgOrderMinor?: DailySeriesBlock;
  series?: { sales: number[] | null; orders: number[] | null; leads: number[] };
  postViews?: { now: number | null; prev: number | null; series: number[] | null; measuredPosts: number; /** More posts than Results reads: the number is "at least". */ cut?: boolean; reason: string | null };
}
