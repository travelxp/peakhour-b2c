import { readNotStartedIdeas } from "@/lib/plan-not-started";
import { api } from "@/lib/api";

/**
 * Content > Plan: the api's one-record contract (peakhour-api build-plan CONTRACT.md items 1-10). Types only mirror the wire; a route that is not
 * deployed yet answers 404 and the page shows it as an error with Try again, never as "nothing here".
 */
export type IdeaOrigin = "holiday" | "news" | "customer_question" | "growth_plan" | "worked_before" | "studio" | "your_idea" | "trend" | "store";
export type WeekGoal = "sales" | "leads" | "awareness";
export type PlanStage = "idea" | "outline_ready" | "being_written" | "waiting_ok" | "scheduled" | "posted";

export const STAGE_LABEL: Record<PlanStage, string> = {
  idea: "Ideas",
  outline_ready: "Outline ready",
  being_written: "Being written",
  waiting_ok: "Waiting for your OK",
  scheduled: "Going out",
  posted: "Posted",
};

/** The short words the Ideas list and This week show for a stage. */
export const STAGE_WORD: Record<PlanStage, string> = {
  idea: "Idea",
  outline_ready: "Outline ready",
  being_written: "Being written",
  waiting_ok: "Waiting for OK",
  scheduled: "Scheduled",
  posted: "Posted",
};

export const GOAL_LABEL: Record<WeekGoal, string> = { sales: "More sales", leads: "More leads", awareness: "More people know us" };
export const GOAL_SHORT: Record<WeekGoal, string> = { sales: "more sales", leads: "more leads", awareness: "more people know us" };

export const ORIGIN_LABEL: Record<IdeaOrigin, string> = {
  holiday: "Holiday",
  news: "News",
  customer_question: "Customer question",
  growth_plan: "Growth campaign",
  worked_before: "Worked before",
  studio: "Studio",
  your_idea: "Your idea",
  trend: "Search trend",
  store: "Your store",
};

export interface PlanIdeaRow {
  _id: string;
  title: string;
  status?: string;
  description?: string;
  source?: string;
  origin?: IdeaOrigin;
  reasonLine?: string;
  goalFit?: WeekGoal[];
  plannedFor?: string;
  plannedChannel?: string;
  starred?: boolean;
  createdAt?: string;
}

export interface PlanWeek {
  weekStart: string;
  goal: WeekGoal | null;
  postCount: 3 | 5 | 7 | null;
  weeklyPlanOn: boolean;
  nextIdeasAt: string | null;
  weeklyPrice: { action: string; peaks: number | null };
  days: Array<{
    date: string;
    items: Array<{ kind: "idea" | "draft" | "repurposed" | "post"; id: string; title: string; channels: string[]; stage: PlanStage; href: string }>;
  }>;
}

export interface PlanSkipped {
  items: Array<{ title: string; reason: "close_to_post" | "set_aside" | "deleted" | "already_planned"; matchTitle: string | null; matchDate: string | null; at: string }>;
  setAsideCount: number;
}

export interface PlanInputs {
  cadence: { weeklyPlanOn: boolean; nextIdeasAt: string | null; signalIdeasThisWeek: number; signalIdeasMax: number };
  inputs: Array<{ key: "customer_questions" | "goal_and_growth" | "news_and_trends" | "posts_and_store"; detail: string }>;
}

/** One holiday of the business: the ideas made for its next date, and the best one to open (api GET /plan/holidays). */
export interface HolidayIdeaStat {
  key: string;
  date: string;
  ideaCount: number;
  firstIdeaId: string | null;
  /** The api's own rule: false for a tentative, postponed, cancelled or regional date, which never offers Get ideas. */
  canGetIdeas: boolean;
}

export interface PlanRecord {
  key: string;
  kind: "idea" | "draft" | "repurposed" | "post";
  id: string;
  ideaId?: string;
  title: string;
  channels: string[];
  stage: PlanStage;
  approved: boolean;
  problem?: "failed";
  starred?: true;
  owner?: string;
  movedAt: string | null;
  movedBy: "auto" | string;
  expiresAt?: string;
  scheduledAt?: string;
  href: string;
}

/** What the By stage board is asked for. `mine`: only the signed-in person's cards (the api answers for the session's user). */
export interface BoardQuery {
  kept: boolean;
  stuck: boolean;
  q: string;
  mine?: boolean;
}

export interface PlanBoard {
  /** `countIsFloor`: the api stopped counting (a very large Posted column); show the count as "N+". */
  columns: Array<{ stage: PlanStage; count: number; items: PlanRecord[]; countIsFloor?: boolean }>;
  /** Set by the api when it applied `mine=1`. Without it a Mine page must not show the list (an older api ignores the parameter and answers for everyone). */
  mine?: boolean;
}

/**
 * Every Plan query key starts with "pipeline-ideas", the key the rest of the app already invalidates after it changes an idea (the strategist page, the news
 * approval, the pipeline), so any of those refreshes Plan too without knowing about it.
 */
export const planKeys = {
  ideas: ["pipeline-ideas", "plan", "ideas"] as const,
  week: ["pipeline-ideas", "plan", "week"] as const,
  skipped: ["pipeline-ideas", "plan", "skipped"] as const,
  inputs: ["pipeline-ideas", "plan", "inputs"] as const,
  quote: ["pipeline-ideas", "plan", "week-quote"] as const,
  board: (f: BoardQuery) => ["pipeline-ideas", "plan", "board", f] as const,
  setAside: ["pipeline-ideas", "plan", "set-aside"] as const,
  holidays: ["pipeline-ideas", "plan", "holidays"] as const,
  all: ["pipeline-ideas", "plan"] as const,
};

/** The statuses of an idea not started. The api filters with ?stage=idea; an api that does not yet must not make an archived or published idea look like one. */

export const planApi = {
  ideas: () => readNotStartedIdeas<PlanIdeaRow>(),
  setAsideIdeas: () => api.get<PlanIdeaRow[]>("/v1/content/ideas?setAside=1"),
  setAside: (id: string) => api.post<unknown>(`/v1/content/plan/ideas/${id}/set-aside`),
  week: () => api.get<PlanWeek>("/v1/content/plan/week"),
  quote: () => api.get<{ action: string; peaks: number }>("/v1/content/plan/week/quote"),
  skipped: () => api.get<PlanSkipped>("/v1/content/plan/skipped?days=7"),
  inputs: () => api.get<PlanInputs>("/v1/content/plan/inputs"),
  holidays: () => api.get<{ events: HolidayIdeaStat[] }>("/v1/content/plan/holidays").then((r) => r.events),
  board: (f: BoardQuery) => {
    const p = new URLSearchParams();
    if (f.mine) p.set("mine", "1");
    if (f.kept) p.set("kept", "1");
    if (f.stuck) p.set("stuck", "1");
    if (f.q.trim()) p.set("q", f.q.trim());
    const qs = p.toString();
    return api.get<PlanBoard>(`/v1/content/plan/board${qs ? `?${qs}` : ""}`);
  },
  setGoal: (goal: WeekGoal) => api.put<{ goal: WeekGoal }>("/v1/content/plan/goal", { goal }),
  planWeek: (body: { goal: WeekGoal; postCount: 3 | 5 | 7; acceptedPricePeaks?: number }, headers: Record<string, string>) => api.post<{ week: PlanWeek; newIdeaIds: string[] }>("/v1/content/plan/week", body, headers),
  backToIdeas: (kind: string, id: string) => api.post<{ record: PlanRecord }>(`/v1/content/plan/records/${kind}/${id}/back-to-ideas`),
};
