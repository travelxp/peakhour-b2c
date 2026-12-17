import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { backBanner, filterBoard, isStuck } from "./board-view";
import { filterCounts, filterPlanIdeas, originLabel } from "./plan-view";
import { planIdeasQuery } from "@/lib/nav-queries";
import { planKeys } from "./plan-api";
import type { PlanIdeaRow, PlanRecord } from "./plan-api";

const idea = (o: Partial<PlanIdeaRow>): PlanIdeaRow => ({ _id: "i", title: "T", ...o });
const rec = (o: Partial<PlanRecord>): PlanRecord => ({ key: "k", kind: "idea", id: "i", title: "T", channels: [], stage: "being_written", approved: false, movedAt: null, movedBy: "auto", href: "/x", ...o });

describe("Ideas filters", () => {
  const rows = [
    idea({ _id: "a", title: "Hamper guide", origin: "holiday", goalFit: ["sales"], reasonLine: "Orders must ship by 18 Dec." }),
    idea({ _id: "b", title: "Is it Ceylon?", origin: "customer_question" }),
    idea({ _id: "c", title: "Packing day", origin: "your_idea" }),
    idea({ _id: "d", title: "Old one", source: "manual" }),
  ];
  it("fits the goal only when the idea says it does", () => {
    expect(filterPlanIdeas(rows, "goal", "sales", "").map((i) => i._id)).toEqual(["a"]);
    expect(filterPlanIdeas(rows, "goal", null, "")).toEqual([]);
  });
  it("counts each chip from the same rule as the list", () => {
    expect(filterCounts(rows, "sales")).toEqual({ all: 4, goal: 1, questions: 1, yours: 2 });
  });
  it("searches the title and the reason line", () => {
    expect(filterPlanIdeas(rows, "all", null, "ship by").map((i) => i._id)).toEqual(["a"]);
  });
  it("an idea from before origins existed reads as the nearest old kind", () => {
    expect(originLabel({ source: "manual" })).toBe("Your idea");
    expect(originLabel({ source: "trending" })).toBe("News");
  });
});

describe("By stage filters and banners", () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  it("stuck is more than 5 days in a stage that waits on work, never an idea or a scheduled post", () => {
    expect(isStuck(rec({ movedAt: "2026-12-10T00:00:00Z" }), now)).toBe(true);
    expect(isStuck(rec({ movedAt: "2026-12-15T00:00:00Z" }), now)).toBe(false);
    expect(isStuck(rec({ stage: "idea", movedAt: "2026-11-01T00:00:00Z" }), now)).toBe(false);
    expect(isStuck(rec({ stage: "scheduled", movedAt: "2026-11-01T00:00:00Z" }), now)).toBe(false);
  });
  it("kept and search", () => {
    const items = [rec({ key: "1", title: "A", starred: true }), rec({ key: "2", title: "B" })];
    expect(filterBoard(items, "kept", "", now).map((r) => r.key)).toEqual(["1"]);
    expect(filterBoard(items, "all", "b", now).map((r) => r.key)).toEqual(["2"]);
  });
  it("the three refusals have the banner words; other errors have none", () => {
    expect(backBanner(new ApiError("APPROVED_CANNOT_MOVE_BACK", "x", 409))?.text).toMatch(/approved post can't be moved back/);
    expect(backBanner(new ApiError("SCHEDULED_CANNOT_MOVE_BACK", "x", 409))?.calendar).toBe(true);
    expect(backBanner(new ApiError("ONLY_SENDER_CAN_TAKE_BACK", "x", 409))?.text).toMatch(/Only the person who sent/);
    expect(backBanner(new ApiError("BOOM", "x", 500))).toBeNull();
    expect(backBanner(new Error("x"))).toBeNull();
  });
});

describe("prefetch", () => {
  it("the Plan route warms the same key the Ideas page reads", () => {
    expect(planIdeasQuery.queryKey).toEqual([...planKeys.ideas]);
  });
});

describe("ideasCadence", () => {
  it("names the plan's own weekday, never a fixed one, and promises nothing when the plan is off", async () => {
    const { ideasCadence } = await import("./plan-view");
    expect(ideasCadence(true, 2)).toBe("New ideas every Tuesday");
    expect(ideasCadence(true, undefined)).toBe("New ideas every week");
    expect(ideasCadence(false, 1)).toBe("New ideas when you ask");
    expect(ideasCadence(undefined, 1)).toBe("New ideas when you ask");
  });
});
