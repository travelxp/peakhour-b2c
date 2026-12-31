import { describe, expect, it, vi } from "vitest";
import type { HomeResponse, LearningResponse } from "@/lib/api/growth-v2";
import { billedBy, weeklyOutcomePoints, workingTiles } from "./growth-console";
const dl = vi.hoisted(() => ({ downloadText: vi.fn() }));
vi.mock("@/lib/download", () => dl);

import { csvWindow, downloadWorkingCsv, testChannel, testVersion, workingCsv } from "./growth-working";

const unit = { one: "order", many: "orders" };

const home = (over: Record<string, unknown> = {}): HomeResponse =>
  ({
    window: { key: "28d", from: "2026-10-27", to: "2026-11-24", days: 28, compare: "last_period" },
    outcome: { kind: "sales", label: "orders", optimizeFor: "count" },
    efficiency: { metric: "cost_per_outcome", you: { value: 492 } },
    pacing: { spentThisMonth: { value: 1000, currency: "INR" }, monthlyCeiling: { value: 70000, currency: "INR" }, daysLeft: 6 },
    kpis: [
      {
        key: "outcomes",
        label: "Orders",
        figure: { value: 118 },
        change: { value: 0.21 },
        spark: [{ value: 10 }, { value: 12 }, { absent: "window_predates_store" }, { value: 20 }, { value: 22 }, { value: 25 }, { value: 30 }, { value: 33 }],
        priorSpark: [{ value: 8 }, { absent: "outcomes_unreadable" }, { value: 9 }, { value: 11 }, { value: 15 }, { value: 18 }, { value: 21 }, { value: 24 }],
      },
      { key: "cost_per_outcome", label: "Cost per order", figure: { value: 492 }, change: { value: -0.14 } },
      { key: "spend", label: "Ad spend", figure: { value: 58000 }, change: { value: 0.05 } },
    ],
    ...over,
  }) as unknown as HomeResponse;

const arm = (label: string, results: number, clicks = 900, channel = "meta") => ({ label, channel, results, clicks });
const experiments = (): LearningResponse["experiments"] =>
  [
    { id: "e1", title: "Hamper video vs photo carousel", status: "ended", verdict: "winner", lift: { absent: "judged_by_its_tripwire_not_by_lift" }, kind: "council_bet", test: { channel: "meta", days: 14, measure: "results", a: arm("Video", 38), b: arm("Photo, carousel", 21) } },
    { id: "e2", title: "Ads held out of some areas", status: "running", startedAt: "2026-11-01T00:00:00Z", lift: { absent: "no_holdout_reading_yet" }, kind: "holdout" },
  ] as LearningResponse["experiments"];

describe("the weekly line and its prior (GROWTHW)", () => {
  it("★each week carries the same week one window earlier, by position; a week either side could not read has no figure, never a 0", () => {
    const pts = weeklyOutcomePoints(home());
    // the third week (index 2) is unreadable now, so it is left out; the second week's prior was unreadable, so that point has no prior
    expect(pts).toHaveLength(7);
    expect(pts[0]).toMatchObject({ value: 10, prior: 8 });
    expect(pts[1]).toEqual({ date: pts[1]!.date, value: 12 });
    expect(pts[2]).toMatchObject({ value: 20, prior: 11 });
    expect(pts[6]).toMatchObject({ value: 33, prior: 24 });
  });
  it("with compare off there is no prior line at all", () => {
    const h = home();
    delete (h.kpis[0] as { priorSpark?: unknown }).priorSpark;
    expect(weeklyOutcomePoints(h).every((p) => p.prior === undefined)).toBe(true);
  });
});

describe("the tile that says why view-only orders are not counted", () => {
  const tile = (connected?: ReadonlySet<string>) => workingTiles(home(), "vs prior 28 days", "last 28 days", connected).find((x) => x.label === "Orders after seeing an ad")!;
  it("is a reason, never a 0", () => {
    expect(tile().na).toBe("Not counted");
    expect(tile().value).toBeUndefined();
  });
  it("★names only the apps whose ads this business runs (a Meta ad account is Instagram and Facebook)", () => {
    expect(tile(new Set(["meta", "linkedin", "x"])).source).toBe("Instagram, Facebook and LinkedIn also report orders after only a view; we count clicks only");
    expect(tile(new Set(["meta"])).source).toBe("Instagram and Facebook also report orders after only a view; we count clicks only");
    expect(tile(new Set(["linkedin"])).source).toBe("LinkedIn also reports orders after only a view; we count clicks only");
    expect(tile(new Set(["linkedin"])).source).not.toContain("Instagram");
    // organic pages are not ad platforms: a store that only posts to Instagram and Facebook runs no ads there
    expect(tile(new Set(["instagram", "facebook"])).source).toBe("Some channels also report orders after only a view; we count clicks only");
  });
  it("★names nobody when no such ad platform is connected or the list is not known: the general words", () => {
    const general = "Some channels also report orders after only a view; we count clicks only";
    expect(tile().source).toBe(general);
    expect(tile(new Set()).source).toBe(general);
    expect(tile(new Set(["x", "google_ads"])).source).toBe(general);
  });
});

describe("the Tests columns: Channel, Version A, Version B", () => {
  it("a called test names its channel and both versions, the winner first and marked", () => {
    const [t] = experiments();
    expect(testChannel(t!)).toBe("Instagram and Facebook");
    expect(testVersion(t!, "a", unit)).toEqual({ name: "Video", figure: "38 orders", won: true });
    expect(testVersion(t!, "b", unit)).toEqual({ name: "Photo, carousel", figure: "21 orders", won: false });
  });
  it("★a test across two channels names both, never a single one", () => {
    const e = { test: { days: 9, measure: "results", a: arm("Video", 5, 1, "meta"), b: arm("Search", 4, 1, "google_ads") } } as never;
    expect(testChannel(e)).toBe("Instagram and Facebook and Google");
  });
  it("a test read on clicks says clicks, and one result is singular", () => {
    const e = { test: { channel: "google_ads", days: 9, measure: "clicks", a: arm("With", 1, 1), b: arm("Without", 1, 40) } } as never;
    expect(testVersion(e, "a", unit)!.figure).toBe("1 click");
    expect(testVersion(e, "b", unit)!.figure).toBe("40 clicks");
    expect(testChannel(e)).toBe("Google");
  });
  it("a holdout has no versions and no channel: a dash, not a made-up one", () => {
    const [, holdout] = experiments();
    expect(testChannel(holdout!)).toBe("–");
    expect(testVersion(holdout!, "a", unit)).toBeUndefined();
  });
});

describe("Download CSV", () => {
  const learning = (): LearningResponse =>
    ({
      experiments: experiments(),
      creativePatterns: [{ key: "k", label: "Hands, first 2 seconds", hookFormat: "video", source: "yours", liftPer1k: { value: 4.2 }, costPerOutcome: { value: 398 }, n: { value: 38 } }],
      benchmarks: [],
      heatmap: { rows: ["Mon", "Tue"], columns: ["Morning", "Evening"], cells: [{ row: "Mon", column: "Evening", figure: { value: 6 } }, { row: "Mon", column: "Morning", figure: { absent: "fewer_than_2_credited_orders" } }] },
      basis: { experiments: "", creativePatterns: "", benchmarks: "", heatmap: "" },
    }) as unknown as LearningResponse;

  it("★is the weekly line with its prior, the tests with their versions, the patterns and the heatmap; an absent figure is an empty cell", () => {
    const csv = workingCsv({ home: home(), learning: learning(), unit });
    const lines = csv.split("\n");
    expect(lines[0]).toBe('"Window","2026-10-27 to 2026-11-23"');
    expect(lines[1]).toMatch(/^"Weeks shown","\d{4}-\d{2}-\d{2} to 2026-11-23"$/);
    expect(lines[3]).toBe('"Week starting","orders from ads","Prior"');
    expect(lines[4]).toMatch(/^"\d{4}-\d{2}-\d{2}",10,8$/);
    expect(lines[5]).toMatch(/^"\d{4}-\d{2}-\d{2}",12,$/);
    expect(csv).toContain('"Hamper video vs photo carousel","Instagram and Facebook","Video","38 orders","Photo, carousel","21 orders","","winner"');
    expect(csv).toContain('"Ads held out of some areas","",');
    expect(csv).toContain('"Hands, first 2 seconds","video","Your ads",4.2,398,38');
    expect(csv).toContain('"Mon",,6');
  });
  it("with compare off there is no Prior column, and with no learning only the weekly line is saved", () => {
    const h = home();
    delete (h.kpis[0] as { priorSpark?: unknown }).priorSpark;
    const csv = workingCsv({ home: h, learning: undefined, unit });
    expect(csv).toContain('"Week starting","orders from ads"\n');
    expect(csv).not.toContain("Prior");
    expect(csv).not.toContain("Test,");
  });
});

describe("the CSV's window and its cells", () => {
  it("★the window row and the file name are the window the api answered (whole months on a month view), not the picker's", () => {
    const h = home({ window: { key: "month", from: "2026-10-01", to: "2026-11-01", days: 31, compare: "last_period" } });
    expect(csvWindow(h)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(workingCsv({ home: h, learning: undefined, unit }).split("\n")[0]).toBe('"Window","2026-10-01 to 2026-10-31"');
  });
  it("★a text cell that starts like a formula is saved as text; numbers and plain text are untouched", () => {
    const l = {
      experiments: [{ ...experiments()[0]!, title: "=HYPERLINK(\"http://x\")" }, { ...experiments()[0]!, title: "+1 and -2" }, { ...experiments()[0]!, title: "@sum" }, { ...experiments()[0]!, title: "-5% test" }],
      creativePatterns: [{ key: "k", label: "Plain label", hookFormat: "video", source: "yours", liftPer1k: { value: -4.2 }, costPerOutcome: { value: 398 }, n: { value: 38 } }],
      benchmarks: [],
      heatmap: { rows: [], columns: [], cells: [] },
      basis: { experiments: "", creativePatterns: "", benchmarks: "", heatmap: "" },
    } as unknown as LearningResponse;
    const csv = workingCsv({ home: home(), learning: l, unit });
    expect(csv).toContain("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csv).toContain(`"'+1 and -2",`);
    expect(csv).toContain(`"'@sum",`);
    expect(csv).toContain(`"'-5% test",`);
    expect(csv).toContain('"Plain label","video","Your ads",-4.2,398,38');
  });
});

describe("who bills the ad spend", () => {
  it("names the platform, in the words the merchant knows", () => {
    expect(billedBy([{ platform: "meta" }])).toBe("Meta");
    expect(billedBy([{ platform: "google_ads" }, { platform: "google_ads" }])).toBe("Google");
    expect(billedBy([{ platform: "linkedin" }, { platform: "meta" }])).toBe("LinkedIn and Meta");
    expect(billedBy([{ platform: "x" }, { platform: "tiktok" }, { platform: "meta" }])).toBe("X, TikTok and Meta");
    expect(billedBy([])).toBe("the ad platform");
  });
});

describe("saving the CSV", () => {
  it("★goes through the shared download helper, with a byte-order mark first and the window in the name", () => {
    downloadWorkingCsv("Window,a to b\n", { from: "2026-10-27", to: "2026-11-23" });
    expect(dl.downloadText).toHaveBeenCalledWith("\uFEFFWindow,a to b\n", "whats-working-2026-10-27-to-2026-11-23.csv", "text/csv;charset=utf-8");
  });
});
