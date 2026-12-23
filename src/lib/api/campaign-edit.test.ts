import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/api";
import { campaignEditApi, refusalOf, valueText, whoOf } from "./campaign-edit";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("campaignEditApi", () => {
  it("sends the whole batch in ONE post to the pinned route, the channel and id encoded", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ applied: ["name"], relearn: { will: false, reasons: [] }, dryRun: false });
    await campaignEditApi.save("meta", "12 3", { changes: [{ setting: "name", from: "A", to: "B" }, { setting: "ageMin", from: 18, to: 25 }], adSetId: "9", currency: "INR" });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]![0]).toBe("/v1/growth/campaign-edit/meta/12%203/edit");
    expect(post.mock.calls[0]![1]).toMatchObject({ adSetId: "9", currency: "INR" });
    expect((post.mock.calls[0]![1] as { changes: unknown[] }).changes).toHaveLength(2);
  });
  it("a review is the same route with dryRun", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ applied: [], relearn: { will: true, reasons: ["x"] }, dryRun: true });
    const r = await campaignEditApi.save("google", "77", { changes: [], dryRun: true });
    expect(post.mock.calls[0]![1]).toMatchObject({ dryRun: true });
    expect(r.relearn.will).toBe(true);
  });
  it("reads the log as a list, and undoes by the change's id", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ changes: [{ id: "c1" }] });
    const list = await campaignEditApi.changes("google", "77");
    // ★A plain object, never an array with a property hung on it: a copy of the list would lose `more`.
    expect(list).toEqual({ entries: [{ id: "c1" }], more: false });
    expect(Array.isArray(list)).toBe(false);
    vi.spyOn(api, "get").mockResolvedValue({ changes: [{ id: "c1" }], more: true });
    expect((await campaignEditApi.changes("google", "77")).more).toBe(true);
    // An answer with no list is an empty list, never a crash.
    vi.spyOn(api, "get").mockResolvedValue({});
    expect(await campaignEditApi.changes("google", "77")).toEqual({ entries: [], more: false });
    const post = vi.spyOn(api, "post").mockResolvedValue({});
    await campaignEditApi.undo("google", "77", "c1");
    expect(post.mock.calls[0]![0]).toBe("/v1/growth/campaign-edit/google/77/changes/c1/undo");
  });
});

describe("refusalOf", () => {
  it("shows the channel's own sentence, and says when part of the batch landed first", () => {
    const e = new ApiError("CHANNEL_REFUSED", "That is over your monthly limit.", 409, "r", { applied: ["name"], channelCode: "CEILING" });
    expect(refusalOf(e, "x")).toEqual({ message: "That is over your monthly limit. Some changes were saved first; they are in Changes.", partial: true, code: "CHANNEL_REFUSED" });
  });
  it("a refusal with nothing applied is not partial, and a non-api failure gets the fallback", () => {
    expect(refusalOf(new ApiError("RETIRED_OPTION", "No longer offered.", 400), "x")).toMatchObject({ message: "No longer offered.", partial: false });
    expect(refusalOf(new Error("boom"), "Not saved.")).toEqual({ message: "Not saved.", partial: false });
  });
});

describe("words", () => {
  const money = (n: number) => `$${n}`;
  it("says who, never a user id", () => {
    expect(whoOf({ source: "person", mine: true })).toBe("You");
    expect(whoOf({ source: "person", mine: false })).toBe("A teammate");
    expect(whoOf({ source: "agent" })).toBe("Peakhour");
  });
  it("words values; an empty end date is 'Runs until stopped', never blank", () => {
    expect(valueText("dailyBudget", 12.5, money)).toBe("$12.5 a day");
    expect(valueText("endDate", null, money)).toBe("Runs until stopped");
    // A status in any row (edit, undo or action) reads in the merchant's word, whatever the channel calls it.
    expect([valueText("campaignStatus", "DISABLE", money), valueText("adStatus", "ENABLED", money), valueText("keywordStatus", "PAUSED", money), valueText("campaignStatus", "CAMPAIGN_PAUSED", money)]).toEqual(["Paused", "Running", "Paused", "Paused"]);
    expect(valueText("countries", ["IN", "GB"], money)).toBe("IN, GB");
    expect(valueText("network", ["search", "search_partners"], money)).toBe("Search partners");
    expect(valueText("network", ["search"], money)).toBe("Google Search only");
    expect(valueText("bidding", { strategy: "TARGET_CPA", form: "standard", target: 4 }, money)).toBe("Target cost per action, target 4");
  });
});
