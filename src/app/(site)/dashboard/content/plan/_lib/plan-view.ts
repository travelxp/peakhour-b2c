import { kindOfPipeline } from "@/lib/plan-ideas";
import { ORIGIN_LABEL, type IdeaOrigin, type PlanIdeaRow, type WeekGoal } from "./plan-api";

export type IdeaFilter = "all" | "goal" | "questions" | "yours";

/** The one origin an idea carries. Ideas made before origins existed read as the nearest old kind. */
export function originOf(i: Pick<PlanIdeaRow, "origin" | "source">): IdeaOrigin {
  if (i.origin) return i.origin;
  const k = kindOfPipeline({ source: i.source ?? "", sourceProvenance: undefined } as never);
  return k === "holiday" ? "holiday" : k === "news" ? "news" : k === "yours" ? "your_idea" : "worked_before";
}

export const originLabel = (i: Pick<PlanIdeaRow, "origin" | "source">): string => ORIGIN_LABEL[originOf(i)];

export function filterPlanIdeas(ideas: readonly PlanIdeaRow[], filter: IdeaFilter, goal: WeekGoal | null, q: string): PlanIdeaRow[] {
  const needle = q.trim().toLowerCase();
  return ideas.filter((i) => {
    if (filter === "goal" && !(goal && i.goalFit?.includes(goal))) return false;
    if (filter === "questions" && originOf(i) !== "customer_question") return false;
    if (filter === "yours" && originOf(i) !== "your_idea") return false;
    return !needle || i.title.toLowerCase().includes(needle) || (i.reasonLine ?? i.description ?? "").toLowerCase().includes(needle);
  });
}

export function filterCounts(ideas: readonly PlanIdeaRow[], goal: WeekGoal | null): Record<IdeaFilter, number> {
  return {
    all: ideas.length,
    goal: filterPlanIdeas(ideas, "goal", goal, "").length,
    questions: filterPlanIdeas(ideas, "questions", goal, "").length,
    yours: filterPlanIdeas(ideas, "yours", goal, "").length,
  };
}

/** "Mon", "Tue" ... for a YYYY-MM-DD day (UTC, so the label never shifts with the viewer's zone). */
export function dayName(date: string): string {
  const t = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(t) ? date : new Date(t).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
}

const SKIP_WHY: Record<string, string> = {
  close_to_post: "close to a post you made",
  set_aside: "you set it aside",
  deleted: "you deleted it",
  already_planned: "already in this week's plan",
};
export const skipReason = (r: string): string => SKIP_WHY[r] ?? "skipped";

/** When new ideas come, from the plan's own weekday: never a fixed day. With the weekly plan off there is no weekly promise. */
export function ideasCadence(weeklyPlanOn: boolean | undefined, weekday: number | undefined): string {
  if (!weeklyPlanOn) return "New ideas when you ask";
  const day = WEEKDAY_NAME[(weekday ?? 0) - 1];
  return day ? `New ideas every ${day}` : "New ideas every week";
}
const WEEKDAY_NAME = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
