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
  /** The saved "Post news without asking me" choice. */
  skipLastLook: boolean;
  /** The plan includes auto-approve publishing: when false the choice cannot be turned on. */
  skipAllowed: boolean;
  /** The news channels Autonomy lets Peakhour post on by itself right now. */
  selfChannels: string[];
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
  /** Turning it on is sent with `confirm: true`: the person has been shown the price per article and agreed. Turning it off needs none. */
  setWriteNews: (on: boolean) => api.put<{ writeNewsForMe: boolean }>("/v1/content/plan/news/setting", on ? { writeNewsForMe: true, confirm: true } : { writeNewsForMe: false }),
  setSkipLastLook: (on: boolean) => api.put<{ skipLastLook: boolean }>("/v1/content/plan/news/setting", { skipLastLook: on }),
};
