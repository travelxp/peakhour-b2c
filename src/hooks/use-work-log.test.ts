import { describe, expect, it } from "vitest";
import { buildWorkLog, metricSentence } from "./use-work-log";
import type { HomeWork } from "./use-home-work";
import type { HomeSummary } from "./use-home-summary";
import type { Job } from "./use-jobs";

const work = { totals: { published: 18, drafted: 0, leads_captured: 1, conversations_resolved: 0, reviews_replied: 2, actions_executed: 0 } } as unknown as HomeWork;
const summary = { activity: { windowHours: 24, since: "", pillars: [{ pillar: "support", metric: "conversations_resolved", count: 3 }, { pillar: "content", metric: "published", count: 2 }] } } as unknown as HomeSummary;

describe("metricSentence", () => {
  it("starts with a verb and pluralises", () => {
    expect(metricSentence("published", 1)).toBe("Published 1 post");
    expect(metricSentence("published", 1800)).toBe("Published 1,800 posts");
    expect(metricSentence("reviews_replied", 2)).toBe("Replied to 2 reviews");
    // "Changed" is one of the design verbs; "Carried out" is not.
    expect(metricSentence("actions_executed", 3)).toBe("Changed 3 things");
  });
});

describe("buildWorkLog", () => {
  it("unfiltered: non-zero metrics plus finished and failed jobs", () => {
    const jobs = [{ _id: "a", kind: "k", status: "done", displayName: "Studio batch" }, { _id: "b", kind: "k", status: "failed", displayName: "Import" }, { _id: "c", kind: "k", status: "running" }] as Job[];
    const { rows } = buildWorkLog({ work, jobs });
    expect(rows.map((r) => r.title)).toEqual(["Published 18 posts", "Replied to 2 reviews", "Captured 1 lead", "Finished Studio batch", "Could not finish Import"]);
  });
  it("per pillar: only that pillar, and says the span is shorter", () => {
    const r = buildWorkLog({ pillar: "inbox", summary, work });
    expect(r.rows.map((x) => x.title)).toEqual(["Resolved 3 conversations"]);
    expect(r.note).toMatch(/24 hours/);
  });
  it("a pillar with no source has no rows and no invented ones", () => {
    expect(buildWorkLog({ pillar: "website", summary }).rows).toEqual([]);
  });
});
