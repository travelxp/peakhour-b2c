import { describe, expect, it } from "vitest";
import { campaignHref, canRetryChannel, createdWords, fixHref, fixLabel, openIdsOf, refusalLine, reviewWords, startRunning, startStalled, startedHeadline, mayBeLive } from "./plan-started";
import type { PlanChannelResult } from "@/lib/api/campaign-plan";
import { exclusionLines, nextWords } from "./plan-started";

const money = (n: number) => `Rs ${n}`;
const ch = (o: Partial<PlanChannelResult> & Pick<PlanChannelResult, "channel" | "state">): PlanChannelResult => o;

describe("refusalLine", () => {
  it("★puts a platform's own refusal in its mouth (the apps' names), and Peakhour's own checks in Peakhour's", () => {
    expect(refusalLine(ch({ channel: "meta", state: "refused", source: "platform", message: "Ads are paused." }))).toBe("Instagram and Facebook says: Ads are paused.");
    expect(refusalLine(ch({ channel: "meta", state: "refused", source: "peakhour", message: "Ads are paused." }))).toBe("Ads are paused.");
    expect(refusalLine(ch({ channel: "linkedin", state: "needs", message: "Add a landing page." }))).toBe("Add a landing page.");
    expect(refusalLine(ch({ channel: "google", state: "not_available", source: "platform", message: "Not yet." }))).toBe("Google says: Not yet.");
    expect(refusalLine(ch({ channel: "meta", state: "rolled_back", message: "Paused again." }))).toBe("Paused again.");
    expect(refusalLine(ch({ channel: "meta", state: "refused" }))).toBeUndefined();
  });
});

describe("reviewWords", () => {
  it("puts a review state in plain words and never relabels an unknown one as approved", () => {
    expect(reviewWords("PENDING_REVIEW")).toMatch(/^In review/);
    expect(reviewWords("DISAPPROVED")).toBe("Not approved by the channel");
    expect(reviewWords("WITH_ISSUES")).toBe("Approved with limits");
    expect(reviewWords("some_new_state")).toBe("some new state");
    expect(reviewWords(undefined)).toBeUndefined();
  });
});

describe("fixHref: the boost fix links land where the merchant can act (RV boost)", () => {
  it("a post under the wrong goal opens the goal picker's card; ad-writing rows with a post open the post's row, which has its Clear", () => {
    expect(fixHref("p1", ch({ channel: "meta", state: "needs", fix: { target: "goal" } }))).toBe("/dashboard/growth/campaigns/new/plan?draft=p1#plan-goal");
    expect(fixHref("p1", ch({ channel: "meta", state: "needs", fix: { target: "settings", settingKey: "boost_post" } }))).toBe("/dashboard/growth/campaigns/new/plan?draft=p1&tab=meta&setting=boost_post#plan-settings");
  });
});

describe("fixHref", () => {
  it("links to the one place the api named, and to nothing when it named none", () => {
    expect(fixHref("p1", ch({ channel: "linkedin", state: "needs", fix: { target: "settings", settingKey: "group" } }))).toBe("/dashboard/growth/campaigns/new/plan?draft=p1&tab=linkedin&setting=group#plan-settings");
    expect(fixHref("p1", ch({ channel: "meta", state: "needs", fix: { target: "landing" } }))).toBe("/dashboard/growth/campaigns/new/plan?draft=p1#plan-landing");
    expect(fixHref("p1", ch({ channel: "meta", state: "needs", fix: { target: "ads" } }))).toContain("#plan-ads");
    expect(fixHref("p1", ch({ channel: "google", state: "needs", fix: { target: "connect" } }))).toBe("/dashboard/integrations");
    expect(fixHref("p1", ch({ channel: "meta", state: "refused" }))).toBeUndefined();
    expect(fixLabel({ target: "landing" })).toBe("Add the landing page");
  });
});

describe("canRetryChannel", () => {
  it("only on a start that did not finish, and only where the api says the channel can be retried alone", () => {
    expect(canRetryChannel({ status: "start_failed" }, { state: "refused", retryable: true })).toBe(true);
    expect(canRetryChannel({ status: "start_failed" }, { state: "refused", retryable: false })).toBe(false);
    expect(canRetryChannel({ status: "start_failed" }, { state: "refused" })).toBe(false);
    for (const status of ["started", "starting", "draft"] as const) expect(canRetryChannel({ status }, { state: "refused", retryable: true }), status).toBe(false);
  });
});

describe("openIdsOf and campaignHref", () => {
  it("Meta and X open by the platform id, the others by row id (Google may have several)", () => {
    expect(openIdsOf(ch({ channel: "meta", state: "started", campaignId: "row1", platformCampaignId: "123" }))).toEqual(["123"]);
    expect(openIdsOf(ch({ channel: "meta", state: "started", campaignId: "row1" }))).toEqual(["row1"]);
    expect(openIdsOf(ch({ channel: "google", state: "started", campaignId: "r1", campaignIds: ["r1", "r2"], platformCampaignId: "9" }))).toEqual(["r1", "r2"]);
    expect(openIdsOf(ch({ channel: "tiktok", state: "created_paused" }))).toEqual([]);
    expect(campaignHref("tiktok", "t 1")).toBe("/dashboard/growth/campaigns/t%201?channel=tiktok");
  });
});

describe("createdWords", () => {
  it("says what was made and whether it runs, and nothing for a channel that made nothing", () => {
    expect(createdWords(ch({ channel: "meta", state: "started", campaignId: "c", budget: 6000 }), money)).toBe("1 campaign, running, Rs 6000 for this channel");
    expect(createdWords(ch({ channel: "google", state: "created_paused", campaignIds: ["a", "b"] }), money)).toBe("2 campaigns, made paused");
    expect(createdWords(ch({ channel: "meta", state: "rolled_back", campaignId: "c" }), money)).toBe("1 campaign, paused again");
    expect(createdWords(ch({ channel: "meta", state: "rollback_failed", campaignId: "c" }), money)).toContain("may still be running");
    expect(createdWords(ch({ channel: "meta", state: "refused" }), money)).toBeUndefined();
  });
});

describe("startedHeadline", () => {
  const plan = (status: "started" | "start_failed" | "starting", outcome: "all_started" | "rolled_back" | "nothing_created", channels: PlanChannelResult[]) => ({ status, start: { at: "x", outcome, channels } });
  it("never says nothing is spending while a channel is running", () => {
    const h = startedHeadline(plan("start_failed", "rolled_back", [ch({ channel: "meta", state: "started" }), ch({ channel: "linkedin", state: "refused" })]));
    expect(h).toContain("Running on Instagram and Facebook");
    expect(h).toContain("LinkedIn has not started");
    expect(h).not.toContain("Nothing is spending");
  });
  it("says each of the other outcomes, and a channel that may still spend wins over a calm sentence", () => {
    expect(startedHeadline(plan("started", "all_started", [ch({ channel: "meta", state: "started" })]))).toContain("created on every channel");
    expect(startedHeadline(plan("start_failed", "rolled_back", [ch({ channel: "meta", state: "rolled_back" })]))).toContain("Nothing is spending");
    expect(startedHeadline(plan("start_failed", "nothing_created", [ch({ channel: "meta", state: "needs" })]))).toContain("Nothing was created");
    expect(startedHeadline(plan("start_failed", "rolled_back", [ch({ channel: "meta", state: "rollback_failed" })]))).toContain("may still be spending");
    // ★a paused campaign exists (a channel Start rolled back) even when the plan's outcome word says nothing_created: it never claims nothing was created
    const h2 = startedHeadline(plan("start_failed", "nothing_created", [ch({ channel: "meta", state: "rolled_back" }), ch({ channel: "linkedin", state: "refused" })]));
    expect(h2).not.toContain("Nothing was created");
    expect(h2).toContain("paused");
    expect(startedHeadline(plan("start_failed", "rolled_back", [ch({ channel: "meta", state: "needs" })]))).toContain("Nothing was created");
    // ★one channel running and another that could not be paused: never "retry it"; it says the channel may be spending
    const h3 = startedHeadline(plan("start_failed", "rolled_back", [ch({ channel: "meta", state: "started" }), ch({ channel: "linkedin", state: "rollback_failed" })]));
    expect(h3).toContain("may be spending");
    expect(h3).not.toContain("retry it");
    expect(startedHeadline({ status: "draft", start: undefined })).toContain("Nothing has been created");
  });
});

describe("nextWords", () => {
  const plan = (channels: PlanChannelResult[], extra = {}) => ({ status: "started" as const, endDate: "2026-12-20", stockGuard: true, rebalance: true, start: { at: "x", outcome: "all_started" as const, channels }, ...extra });
  it("★says only what is true of the record: nothing for a start that made nothing, the end date and watchers for a running one", () => {
    expect(nextWords(plan([ch({ channel: "meta", state: "refused" })]))).toEqual([]);
    const w = nextWords(plan([ch({ channel: "meta", state: "started" })]));
    expect(w[0]).toBe("It runs until 2026-12-20, or until you pause it.");
    expect(w.join(" ")).toContain("Undo for 24 hours");
    expect(nextWords(plan([ch({ channel: "meta", state: "started" })], { stockGuard: false, rebalance: false })).join(" ")).not.toContain("stock");
    expect(nextWords(plan([ch({ channel: "tiktok", state: "created_paused" })]))).toEqual(["A campaign made paused stays paused until you switch it on."]);
  });
  it("CAMPNEW: says when the first figures show, and names the held-back region as the comparison only when one was held back", () => {
    const run = [ch({ channel: "meta", state: "started" })];
    expect(nextWords(plan(run))[1]).toBe("The first spend, clicks and orders show on Campaigns once the channels report them, usually by the next day.");
    // ★the line is said only when the start really had a region to hold back
    expect(nextWords(plan(run, { holdout: true })).at(-1)).toBe("When it ends, how it did shows here and on each campaign's Overview.");
    expect(nextWords(plan(run, { holdout: false })).at(-1)).toBe("When it ends, how it did shows here and on each campaign's Overview.");
    // ★round 8 (A10): a region the plan holds but the start did not keep (a live channel reached it, or none was live) is NOT named as the comparison
    expect(nextWords(plan(run, { holdout: true, holdoutRegion: { label: "Kerala" } as never })).at(-1)).toBe("When it ends, how it did shows here and on each campaign's Overview.");
    const kept = { start: { at: "x", outcome: "all_started" as const, holdoutKept: true, channels: run } };
    expect(nextWords(plan(run, { holdout: true, holdoutRegion: { label: "Kerala" } as never, ...kept })).at(-1)).toBe("When it ends, how it did shows here and on each campaign's Overview, with the region you held back as the comparison, so you see what the ads caused.");
    // ★round 8 (A10): the first-figures line uses the goal's own result word
    expect(nextWords(plan(run, { brief: { goal: "leads" } }))[1]).toBe("The first spend, clicks and leads show on Campaigns once the channels report them, usually by the next day.");
    // a paused-only plan says nothing about figures: nothing is spending
    expect(nextWords(plan([ch({ channel: "tiktok", state: "created_paused" })])).join(" ")).not.toContain("The first spend");
  });
});

describe("fixHref for a connection", () => {
  it("★sends 'Fix the connection' to Connected accounts, not to a section Campaigns no longer has", () => {
    const href = fixHref("p1", ch({ channel: "meta", state: "needs", fix: { target: "connect" } }));
    expect(href).toBe("/dashboard/integrations");
    expect(href).not.toContain("manage-campaigns");
  });
});

describe("exclusionLines", () => {
  const ex = [{ channel: "meta" as const, state: "applied" as const, message: "2 people who bought in the last 30 days are left out of the ads." }, { channel: "google" as const, state: "not_built" as const, message: "Customer lists for Google are not built yet. People who bought recently are not left out on Google." }];
  const started = [ch({ channel: "meta", state: "started" })];
  it("\u2605says each channel's answer in the api's words, keyed by channel, and nothing for a plan with none", () => {
    const start = { at: "x", outcome: "all_started" as const, channels: started, exclusions: ex };
    expect(exclusionLines({ start })).toEqual([{ channel: "meta", message: ex[0]!.message }, { channel: "google", message: ex[1]!.message }]);
    expect(exclusionLines({ start: { ...start, exclusions: undefined } })).toEqual([]);
    expect(exclusionLines({ start: undefined })).toEqual([]);
  });
  it("\u2605a campaign made paused, or one whose rollback failed, may be live: its exclusion line is shown", () => {
    for (const state of ["created_paused", "rollback_failed"] as const) {
      expect(exclusionLines({ start: { at: "x", outcome: "partly_started" as never, channels: [ch({ channel: "meta", state })], exclusions: ex } })).toHaveLength(2);
    }
  });
  it("\u2605says nothing unless a channel started: a rollback or nothing-created start leaves exclusions out", () => {
    expect(exclusionLines({ start: { at: "x", outcome: "rolled_back" as const, channels: [ch({ channel: "meta", state: "rolled_back" })], exclusions: ex } })).toEqual([]);
    expect(exclusionLines({ start: { at: "x", outcome: "nothing_created" as const, channels: [], exclusions: ex } })).toEqual([]);
  });
});

describe("round 8: startRunning, the one running question", () => {
  const T0 = Date.parse("2026-12-22T10:00:00Z");
  const rec = (outcome: string, at = "2026-12-22T10:00:00Z", channels: unknown[] = []) => ({ at, outcome, channels }) as never;
  it("★a final status is checked first (never running, whatever the record says)", () => {
    expect(startRunning({ status: "started", start: rec("in_progress") }, T0 + 1000)).toBe(false);
    expect(startRunning({ status: "start_failed", start: rec("in_progress") }, T0 + 1000)).toBe(false);
  });
  it("★in_progress is running within ten minutes and not after, whatever the plan's own status reads", () => {
    expect(startRunning({ status: "draft", start: rec("in_progress") }, T0 + 9 * 60_000)).toBe(true);
    expect(startRunning({ status: "starting", start: rec("in_progress") }, T0 + 11 * 60_000)).toBe(false);
    expect(startRunning({ status: "draft", start: rec("in_progress") }, T0 + 11 * 60_000)).toBe(false);
  });
  it("★a stale record from an older Start is not trusted for its time: status starting is running, a plain draft is not", () => {
    expect(startRunning({ status: "starting", start: rec("nothing_created", "2026-12-01T10:00:00Z") }, T0)).toBe(true);
    expect(startRunning({ status: "draft", start: rec("nothing_created") }, T0)).toBe(false);
    expect(startRunning({ status: "draft", start: undefined }, T0)).toBe(false);
    expect(startRunning({ status: "starting", start: undefined }, T0)).toBe(true);
  });
  it("an interrupted start is final: not running, and the headline says it was interrupted before the channels", () => {
    const p = { status: "start_failed" as const, start: { at: "2026-12-22T10:00:00Z", outcome: "interrupted" as const, channels: [{ channel: "meta" as const, state: "created_paused" as const }] } };
    expect(startRunning(p, T0 + 99 * 60_000)).toBe(false);
    expect(startedHeadline(p, T0 + 99 * 60_000)).toMatch(/^Start was interrupted before it finished\. /);
  });
  it("★mayBeLive counts started, created paused and a failed rollback, and nothing else", () => {
    const m = (state: string) => mayBeLive({ start: { at: "x", outcome: "rolled_back", channels: [{ channel: "meta", state }] } } as never);
    expect([m("started"), m("created_paused"), m("rollback_failed")]).toEqual([true, true, true]);
    expect([m("refused"), m("rolled_back"), m("skipped")]).toEqual([false, false, false]);
    expect(mayBeLive({ start: undefined })).toBe(false);
  });
});

describe("round 7: a Start that is running", () => {
  const T0 = Date.parse("2026-12-22T10:00:00Z");
  it("★says Starting now BEFORE the empty-channels line (a running start has no channel yet), and after ten minutes says it is taking longer", () => {
    const running = { status: "draft" as const, start: { at: "2026-12-22T10:00:00Z", outcome: "in_progress" as const, channels: [] } };
    expect(startedHeadline(running, T0 + 60_000)).toContain("Starting now");
    expect(startedHeadline(running, T0 + 60_000)).not.toContain("Nothing has been created");
    expect(startedHeadline(running, T0 + 11 * 60_000)).toBe("Start is taking longer than expected. Refresh to check.");
    expect(startedHeadline({ status: "starting" as const, start: running.start }, T0 + 11 * 60_000)).toBe("Start is taking longer than expected. Refresh to check.");
    // a final status is never "taking longer"
    expect(startStalled({ status: "started", start: { ...running.start, outcome: "in_progress" } }, T0 + 99 * 60_000)).toBe(false);
    expect(startStalled({ status: "start_failed", start: { ...running.start, outcome: "in_progress" } }, T0 + 99 * 60_000)).toBe(false);
  });
});
