import { api } from "@/lib/api";
import type { NeedsOkRow } from "@/hooks/use-needs-ok";

/**
 * Content > Plan > News: the api's read (GET /v1/content/plan/news) and its one write. Types only mirror the wire. Approving, changing a time and setting a draft aside are Needs your OK's own
 * routes (`needsOkApi`): one record, one set of rules on both pages.
 */
export type SourceRole = "main" | "same" | "checked";
export type Reliability = "very" | "reliable" | "unproven";

export interface NewsSource {
  role: SourceRole;
  name: string;
  headline: string | null;
  publishedAt: string | null;
  url: string | null;
  reliability: Reliability | null;
}
export interface NewsCheck {
  key: "agree" | "fresh" | "voice";
  ok: boolean;
  title: string;
  detail: string;
}
export interface NewsStory {
  row: NeedsOkRow;
  text: string;
  expiresAt: string;
  proof: { saved: boolean; sources: NewsSource[]; checks: NewsCheck[]; allPassed: boolean };
}
export interface PlanNews {
  zone: string;
  writeNewsForMe: boolean;
  mayPostBySelf: boolean;
  sourceCount: number;
  ready: NewsStory[];
  notWritten: Array<{ id: string; title: string; sourceCount: number }>;
  waiting: { count: number; shown: Array<{ title: string; sourceName: string | null }>; windowHours: number };
}

/** Under "pipeline-ideas" like every Plan key, so an approval on Needs your OK (which invalidates that prefix) refreshes this page too. */
export const newsKeys = { read: ["pipeline-ideas", "plan", "news"] as const };

export const planNewsApi = {
  read: () => api.get<PlanNews>("/v1/content/plan/news"),
  setWriteNews: (on: boolean) => api.put<{ writeNewsForMe: boolean }>("/v1/content/plan/news/setting", { writeNewsForMe: on }),
};
