import { describe, expect, it } from "vitest";
import type { Job } from "@/hooks/use-jobs";
import type { ActivityEntryWire } from "@/lib/api/console-home";
import { freshnessWord, groupItemCount, activityDays, canRetry, canStop, costWord, dayLabel, filterRunning, groupByDay, isRunning, jobProgress, jobTitle, matchesSearch, metaLine, parseByParam, parsePillarParam, parseStatusParam, peaksWord, stopCopy, whoWord, windowFrom } from "./activity";
import { tileCounts } from "./activity-tiles";

const entry = (over: Partial<ActivityEntryWire> = {}): ActivityEntryWire => ({ id: "job:1", kind: "job", pillar: "studio", title: "Finished making your previews", href: "/dashboard/studio", at: "2026-12-01T09:30:00.000Z", outcome: "done", by: "peakhour", ...over });
const job = (over: Partial<Job> = {}): Job => ({ _id: "j1", kind: "creative_previews", status: "running", cancelRequested: false, createdAt: "2026-12-01T10:40:00.000Z", pillar: "studio", by: "person", byName: "Meera Nair", ...over });

describe("filters read from the address", () => {
  it("anything unknown is the default", () => {
    expect(parsePillarParam("growth")).toBe("growth");
    expect(parsePillarParam("nope")).toBe("all");
    expect(parseStatusParam("cancelled")).toBe("cancelled");
    expect(parseStatusParam("zzz")).toBe("any");
    expect(parseByParam("person")).toBe("person");
    expect(parseByParam(null)).toBe("anyone");
  });
});

describe("who and what it cost", () => {
  it("names the person, else the team, else Peakhour", () => {
    expect(whoWord("person", "Tara Sebastian")).toBe("Tara Sebastian");
    expect(whoWord("person", undefined)).toBe("Your team");
    expect(whoWord("peakhour", undefined)).toBe("Peakhour");
    expect(whoWord(undefined, undefined)).toBeUndefined(); // an author the api could not read is never guessed
  });
  it("free, charged, not charged, and nothing when the api does not know", () => {
    expect(costWord({ outcome: "done", peaks: 0 })).toBe("free");
    expect(costWord({ outcome: "done", peaks: 120 })).toBe("120 Peaks");
    expect(costWord({ outcome: "failed", peaks: undefined })).toBe("not charged");
    expect(costWord({ outcome: "failed", peaks: 0 })).toBe("not charged");
    expect(costWord({ outcome: "done", peaks: undefined })).toBeUndefined();
  });
  it("a stopped job says it was charged in full", () => {
    expect(costWord({ outcome: "cancelled", peaks: 60 })).toBe("60 Peaks, charged in full as shown when stopping");
  });
  it("a row with no known author names nobody", () => {
    expect(metaLine(entry({ by: undefined, peaks: 0 }))).toMatch(/^Studio · \d\d:\d\d · free$/);
  });
  it("the grey line reads pillar, who, time, cost", () => {
    const line = metaLine(entry({ peaks: 150, by: "person", byName: "Meera Nair" }));
    expect(line).toMatch(/^Studio · Meera Nair · \d\d:\d\d · 150 Peaks$/);
    expect(metaLine(entry({ outcome: "cancelled", stoppedByName: "Tara Sebastian", peaks: 60 }))).toContain("stopped by Tara Sebastian");
  });
});

describe("the running card's freshness", () => {
  it("says just now, then seconds, then minutes", () => {
    expect(freshnessWord(2_000)).toBe("just now");
    expect(freshnessWord(30_000)).toBe("30 seconds ago");
    expect(freshnessWord(60_000)).toBe("1 minute ago");
    expect(freshnessWord(185_000)).toBe("3 minutes ago");
    expect(freshnessWord(-5)).toBe("just now");
  });
  it("a published post's free line says why it is free; any other free row does not", () => {
    expect(metaLine(entry({ kind: "published", outcome: "done", peaks: 0, writingCharged: true }))).toContain("free (the writing was charged when drafted)");
    // a hand-written post was never charged for drafting: plain "free", whatever the kind
    const handWritten = metaLine(entry({ kind: "published", outcome: "done", peaks: 0 }));
    expect(handWritten).toContain("free");
    expect(handWritten).not.toContain("charged when drafted");
    expect(metaLine(entry({ kind: "job", outcome: "done", peaks: 0, writingCharged: true }))).not.toContain("charged when drafted");
  });
});

describe("running work and who did it", () => {
  const run = (over: Partial<Job>) => job({ status: "running", ...over });
  it("a running job with no 'by' is Peakhour's, in the Done by filter, as the api reads a missing starter", () => {
    const noBy = run({ _id: "a", by: undefined });
    const person = run({ _id: "b", by: "person" });
    const f = (by: "anyone" | "peakhour" | "person") => filterRunning([noBy, person], { pillar: "all", status: "any", by }).map((j) => j._id);
    expect(f("peakhour")).toEqual(["a"]);
    expect(f("person")).toEqual(["b"]);
    expect(f("anyone")).toEqual(["a", "b"]);
  });
});

describe("grouped rows", () => {
  it("a day of answered conversations opens into its list; a single row, a job and another grouped kind do not", () => {
    expect(groupItemCount({ id: "resolved_day:2026-12-01:peakhour", count: 14 })).toBe(14);
    expect(groupItemCount({ id: "resolved_day:2026-12-01:peakhour", count: 1 })).toBeUndefined();
    expect(groupItemCount({ id: "resolved_day:2026-12-01:peakhour" })).toBeUndefined();
    expect(groupItemCount({ id: "job:1", count: 5 })).toBeUndefined();
  });
});

describe("the Stop box", () => {
  it("a running job: stopping costs nothing extra, but its Peaks (nearest 5) are charged either way", () => {
    expect(stopCopy({ status: "running", peaks: 120 }).cost).toBe("Stopping costs nothing extra, but the 120 Peaks for this job are charged whether you stop it or it finishes.");
    expect(stopCopy({ status: "running", peaks: 122 }).cost).toContain("the 120 Peaks");
    expect(stopCopy({ status: "running", peaks: 120 }).what).toContain("already done is kept");
  });
  it("a running job that cannot stop part-way says it finishes and is charged", () => {
    const c = stopCopy({ status: "running", peaks: 120, stopCharges: 120, stopFinishes: true });
    expect(c.what).toBe("This one cannot be stopped part-way, so it finishes.");
    expect(c.cost).toBe("It finishes and is charged: the 120 Peaks for this job.");
  });
  it("a running job with nothing finished yet is not described as 'not started': it stops at the next safe point, free", () => {
    const c = stopCopy({ status: "running", peaks: 120, stopCharges: 0 });
    expect(c.what).toContain("next safe point");
    expect(c.cost).toMatch(/Nothing has finished yet.*no Peaks are charged/);
    expect(c.what + c.cost).not.toMatch(/not started|taken off the queue/);
  });
  it("a queued job has not started: stopping it charges nothing, and the box says so", () => {
    expect(stopCopy({ status: "pending", peaks: 120 }).cost).toMatch(/costs nothing.*no Peaks are charged/);
    expect(stopCopy({ status: "pending", peaks: 120 }).cost).not.toMatch(/charged whether/);
  });
  it("does not state a price it does not have", () => {
    expect(stopCopy({ status: "running" }).cost).toBe("Stopping costs nothing extra.");
    expect(stopCopy({ status: "running", peaks: 0 }).cost).not.toMatch(/charged whether/);
  });
});

describe("Peaks words, search and the window", () => {
  it("every Peaks figure is the nearest 5, in the Stop box and on a running row alike", () => {
    expect(peaksWord(122)).toBe("120 Peaks");
    expect(peaksWord(123)).toBe("125 Peaks");
    expect(stopCopy({ status: "running", peaks: 123, stopCharges: 123 }).cost).toContain("the 125 Peaks");
  });
  it("the Stop box follows the api's stopCharges: 0 for a queued job, the price for one that already ran", () => {
    expect(stopCopy({ status: "pending", peaks: 120, stopCharges: 0 }).cost).toMatch(/no Peaks are charged/);
    expect(stopCopy({ status: "pending", peaks: 120, stopCharges: 120 }).cost).toContain("the 120 Peaks");
  });
  it("search also finds the who-word, the stopper and the status word", () => {
    const e = { title: "Stopped making your previews", pillar: "studio" as const, by: "peakhour" as const, stoppedByName: "Tara Sebastian", outcome: "cancelled" as const };
    expect(matchesSearch(e, "peakhour")).toBe(true);
    expect(matchesSearch(e, "tara")).toBe(true);
    expect(matchesSearch(e, "cancelled")).toBe(true);
    expect(matchesSearch(e, "failed")).toBe(false);
  });
  it("a failed row with a charge says so", () => {
    expect(costWord({ outcome: "failed", peaks: 120 })).toBe("120 Peaks charged");
    expect(costWord({ outcome: "failed", peaks: 0 })).toBe("not charged");
  });
  it("a custom window falls back to 30 days, and days stay within 1 to 90", () => {
    expect(activityDays({ window: "custom", days: 400 })).toBe(30);
    expect(activityDays({ window: "90d", days: 90 })).toBe(90);
    expect(activityDays({ window: "30d", days: 0 })).toBe(30);
  });
});

describe("progress and titles", () => {
  it("falls back to parts done when the job has no units", () => {
    expect(jobProgress({ childrenTotal: 4, childrenDone: 1 })).toEqual({ done: 1, total: 4 });
    expect(jobProgress({ progress: { totalUnits: 10, processedUnits: 3 } as never, childrenTotal: 4, childrenDone: 1 })).toEqual({ done: 3, total: 10 });
    expect(jobProgress({})).toEqual({ done: 0, total: 0 });
  });
  it("keeps the friendly titles of kinds with no name", () => {
    expect(jobTitle({ kind: "content_analyse" })).toBe("Re-analysing content library");
    expect(jobTitle({ kind: "tag_drafts" })).toBe("Tagging batch");
    expect(jobTitle({ kind: "voice_card_refresh" })).toBe("Refreshing brand voice");
    expect(jobTitle({ kind: "beehiiv_sync_full" })).toBe("Syncing Beehiiv");
  });
  it("Prices and budgets changed counts only the explicit list", () => {
    const rows = [{ id: "summary:growth:stock_pause", count: 2, pillar: "growth" }, { id: "summary:growth:rebalance", count: 3, pillar: "growth" }, { id: "summary:growth:overlap_pause", count: 1, pillar: "growth" }, { id: "summary:growth:plan_started", count: 9, pillar: "growth" }, { id: "summary:commerce:action", count: 4, pillar: "commerce" }];
    expect(tileCounts(rows as never).changes).toBe(10);
  });
});

describe("who may press what", () => {
  it("viewers press nothing; editors stop their team's work; owners and admins stop anything", () => {
    expect(canStop("viewer", { by: "person" })).toBe(false);
    expect(canStop("editor", { by: "person" })).toBe(true);
    expect(canStop("editor", { by: "peakhour" })).toBe(false);
    expect(canStop("admin", { by: "peakhour" })).toBe(true);
    expect(canStop("owner", { by: "peakhour" })).toBe(true);
    expect(canStop(undefined, { by: "person" })).toBe(false);
    expect([canRetry("viewer"), canRetry("editor"), canRetry("admin"), canRetry(undefined)]).toEqual([false, true, true, false]);
  });
});

describe("running now follows the filters", () => {
  const jobs = [job(), job({ _id: "j2", pillar: "content", by: "peakhour" })];
  it("keeps every running job on the default filters", () => {
    expect(filterRunning(jobs, { pillar: "all", status: "any", by: "anyone" })).toHaveLength(2);
    expect(filterRunning(jobs, { pillar: "all", status: "running", by: "anyone" })).toHaveLength(2);
  });
  it("routine upkeep is never shown as work that is running", () => {
    expect(filterRunning([job({ _id: "r", routine: true })], { pillar: "all", status: "any", by: "anyone" })).toEqual([]);
  });
  it("cuts by pillar and by who", () => {
    expect(filterRunning(jobs, { pillar: "content", status: "any", by: "anyone" }).map((j) => j._id)).toEqual(["j2"]);
    expect(filterRunning(jobs, { pillar: "all", status: "any", by: "person" }).map((j) => j._id)).toEqual(["j1"]);
  });
  it("a finished-work status hides the card", () => {
    for (const s of ["done", "failed", "cancelled"] as const) expect(filterRunning(jobs, { pillar: "all", status: s, by: "anyone" })).toEqual([]);
  });
  it("running means pending or running; a job is named by its own name else its kind", () => {
    expect(isRunning({ status: "pending" })).toBe(true);
    expect(isRunning({ status: "done" })).toBe(false);
    expect(jobTitle({ displayName: "Sync", kind: "x" })).toBe("Sync");
    expect(jobTitle({ kind: "some_new_kind" })).toBe("Some New Kind");
  });
});

describe("days", () => {
  const now = new Date(2026, 11, 1, 12, 0, 0);
  it("Today, Yesterday, then the plain date", () => {
    expect(dayLabel(new Date(2026, 11, 1, 9).toISOString(), now)).toMatch(/^Today · Tue 1 Dec$/);
    expect(dayLabel(new Date(2026, 10, 30, 9).toISOString(), now)).toMatch(/^Yesterday · Mon 30 Nov$/);
    expect(dayLabel(new Date(2026, 10, 29, 9).toISOString(), now)).toBe("Sun 29 Nov");
  });
  it("groups newest-first entries under their day, in order", () => {
    const g = groupByDay([{ at: new Date(2026, 11, 1, 10).toISOString() }, { at: new Date(2026, 11, 1, 9).toISOString() }, { at: new Date(2026, 10, 30, 18).toISOString() }], now);
    expect(g.map((d) => [d.label.split(" · ")[0], d.items.length])).toEqual([["Today", 2], ["Yesterday", 1]]);
  });
});

describe("search", () => {
  it("every word must match the title, meta, name or pillar", () => {
    const e = entry({ title: "Finished making your previews", byName: "Meera Nair" });
    expect(matchesSearch(e, "")).toBe(true);
    expect(matchesSearch(e, "previews meera")).toBe(true);
    expect(matchesSearch(e, "studio")).toBe(true);
    expect(matchesSearch(e, "previews tara")).toBe(false);
  });
});

describe("the four tiles", () => {
  it("count posts, chats, and prices and budgets changed from the summary rows", () => {
    const rows = [
      { id: "summary:content:published", count: 18, pillar: "content" as const },
      { id: "summary:inbox:resolved", count: 255, pillar: "inbox" as const },
      { id: "summary:commerce:action", count: 14, pillar: "commerce" as const },
      { id: "summary:growth:rebalance", count: 4, pillar: "growth" as const },
      { id: "summary:presence:review_reply", count: 9, pillar: "presence" as const },
    ];
    expect(tileCounts(rows)).toEqual({ posts: 18, chats: 255, changes: 18 });
    expect(tileCounts([])).toEqual({ posts: 0, chats: 0, changes: 0 });
  });
});

describe("windowFrom (FIGS review: send the start day only when the business zone is known)", () => {
  const w = { window: "30d", from: "2026-11-24" };
  it("sends it when the zone is known", () => expect(windowFrom(w, true)).toBe("2026-11-24"));
  it("sends nothing before the zone has loaded, when its read failed, or when none is set", () => {
    // all three leave `ready` false: the page then sends the day count alone
    expect(windowFrom(w, false)).toBeUndefined();
  });
  it("never sends one for a custom range", () => expect(windowFrom({ window: "custom", from: "2026-11-24" }, true)).toBeUndefined());
});
