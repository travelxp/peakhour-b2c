import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/api";
import { FIXTURE_CHANNELS, FIXTURE_HOME, FIXTURE_RULES, previewDecisions } from "@/lib/growth-v2-fixtures";
import { NOT_BUILT, growthV2Api, isNotBuilt, loadChannels, loadHome, loadOrPreview, mandateFor, mergeDecisionPages, notBuiltRow, sameBusiness, type HomeResponse, type RulesResponse } from "./growth-v2";

const notBuilt = (row = "H1") => new ApiError(NOT_BUILT, `This route is built by plan row ${row}.`, 501, "req-1", { row });

describe("loadHome: a refusal is data, a failure is an error", () => {
  it.each(["NO_MANDATE", "NO_BUSINESS_CLOCK"] as const)("returns %s as an answer to show, not a preview and not a throw", async (code) => {
    const r = await loadHome(async () => { throw new ApiError(code, "refused", 409); });
    expect(r).toEqual({ refusal: code, preview: false });
  });
  it("reads the series out of a live response, and still falls back to never a sample", async () => {
    const live = (await loadHome(async () => FIXTURE_HOME)) as { preview: boolean; series?: unknown; pacingSeries?: unknown };
    expect(live.preview).toBe(false);
    expect(live.series).toBeDefined();
    expect(live.pacingSeries).toBeDefined();
    expect(await loadHome(async () => { throw notBuilt("H1"); })).toMatchObject({ preview: true, row: "H1" });
  });
  it.each([["500", new ApiError("INTERNAL", "boom", 500)], ["another 409", new ApiError("ALREADY_DECIDED", "no", 409)]])("rethrows a %s", async (_n, err) => {
    await expect(loadHome(async () => { throw err; })).rejects.toBe(err);
  });
});

describe("loadChannels: a refusal is data, a failure is an error, never a sample", () => {
  it.each(["NO_MANDATE", "NO_BUSINESS_CLOCK"] as const)("returns %s as an answer to show", async (code) => {
    expect(await loadChannels(async () => { throw new ApiError(code, "refused", 409); })).toEqual({ refusal: code, preview: false });
  });
  it("takes the pacing series from a live response, and the sample's own only on a preview", async () => {
    const series = { daysInMonth: 31, points: [{ day: 1, spend: 100 }], ideal: [{ day: 1, spend: 10 }], missingDays: [2] };
    const live = (await loadChannels(async () => ({ ...FIXTURE_CHANNELS, pacing: { ...FIXTURE_CHANNELS.pacing, series } }))) as { preview: boolean; pacingSeries?: { points: unknown[]; missingDays?: number[] } };
    expect(live.preview).toBe(false);
    expect(live.pacingSeries).toMatchObject({ daysInMonth: 31, points: [{ day: 1, spend: 100 }], missingDays: [2] });
    // A live response with no series has none: the sample's line is never lent to it.
    const none = (await loadChannels(async () => FIXTURE_CHANNELS)) as { preview: boolean; pacingSeries?: unknown };
    expect(none.preview).toBe(false);
    expect(none.pacingSeries).toBeUndefined();
  });
  it("★fd7: a 501 is an error the screen shows, never the sample figures", async () => {
    const err = notBuilt("H3");
    await expect(loadChannels(async () => { throw err; })).rejects.toBe(err);
  });
  it("rethrows a 500", async () => {
    const err = new ApiError("CHANNELS_FAILED", "boom", 500);
    await expect(loadChannels(async () => { throw err; })).rejects.toBe(err);
  });
  it("asks the api for the window", async () => {
    const get = vi.spyOn(api, "get").mockResolvedValue(FIXTURE_CHANNELS);
    await growthV2Api.channels("90d");
    expect(get).toHaveBeenCalledWith("/v1/growth/v2/channels?window=90d");
    get.mockRestore();
  });
  it("sends from and to only for a custom window, on both reads", async () => {
    const get = vi.spyOn(api, "get").mockResolvedValue(FIXTURE_CHANNELS);
    await growthV2Api.channels("custom", { from: "2026-10-01", to: "2026-10-09" });
    await growthV2Api.channels("28d", { from: "2026-10-01", to: "2026-10-09" });
    await growthV2Api.home("custom", "last_period", { from: "2026-10-01", to: "2026-10-09" });
    await growthV2Api.home("28d", "last_period");
    expect(get.mock.calls.map((c) => c[0])).toEqual([
      "/v1/growth/v2/channels?window=custom&from=2026-10-01&to=2026-10-09",
      "/v1/growth/v2/channels?window=28d",
      "/v1/growth/v2/home?window=custom&compare=last_period&from=2026-10-01&to=2026-10-09",
      "/v1/growth/v2/home?window=28d&compare=last_period",
    ]);
    get.mockRestore();
  });
});

describe("sameBusiness: the last window is carried over only within one business", () => {
  const prev = { marker: "A's figures" };
  it("keeps the previous data for the same business and drops it for another", () => {
    expect(sameBusiness("biz-A")(prev, { queryKey: ["growth-v2", "biz-A", "home", "7d", "last_period"] })).toBe(prev);
    expect(sameBusiness("biz-B")(prev, { queryKey: ["growth-v2", "biz-A", "home", "7d", "last_period"] })).toBeUndefined();
    expect(sameBusiness("biz-B")(undefined, undefined)).toBeUndefined();
  });
});

describe("loadOrPreview: the 501 NOT_BUILT fallback", () => {
  it("returns the fixture, flagged as a preview with the row that will replace it", async () => {
    const fetcher = vi.fn<() => Promise<HomeResponse>>().mockRejectedValue(notBuilt("H1"));
    const r = await loadOrPreview(fetcher, () => FIXTURE_HOME);
    expect(r.preview).toBe(true);
    expect(r.row).toBe("H1");
    expect(r.data).toBe(FIXTURE_HOME);
  });

  it("returns live data untouched and never flags it a preview", async () => {
    const live: HomeResponse = { ...FIXTURE_HOME, outcome: { kind: "leads", label: "Leads", optimizeFor: "count" } };
    const fixture = vi.fn<() => HomeResponse>(() => FIXTURE_HOME);
    const r = await loadOrPreview(async () => live, fixture);
    expect(r).toEqual({ data: live, preview: false });
    expect(fixture).not.toHaveBeenCalled();
  });

  it.each([
    ["500 INTERNAL", new ApiError("INTERNAL", "boom", 500)],
    ["403 forbidden", new ApiError("FORBIDDEN", "no", 403)],
    ["401", new ApiError("UNAUTHORIZED", "no", 401)],
    ["404 route missing", new ApiError("NOT_FOUND", "no", 404)],
    ["501 with another code", new ApiError("NOT_IMPLEMENTED", "no", 501)],
    ["NOT_BUILT code on a 500", new ApiError(NOT_BUILT, "odd", 500)],
    ["a plain network error", new TypeError("Failed to fetch")],
  ])("rethrows %s instead of showing sample data", async (_name, err) => {
    const fixture = vi.fn<() => RulesResponse>(() => FIXTURE_RULES);
    await expect(loadOrPreview(async () => Promise.reject(err), fixture)).rejects.toBe(err);
    expect(fixture).not.toHaveBeenCalled();
  });
});

describe("isNotBuilt / notBuiltRow", () => {
  it("needs both the 501 status and the NOT_BUILT code", () => {
    expect(isNotBuilt(notBuilt())).toBe(true);
    expect(isNotBuilt(new ApiError(NOT_BUILT, "x", 500))).toBe(false);
    expect(isNotBuilt(new ApiError("X", "x", 501))).toBe(false);
    expect(isNotBuilt(null)).toBe(false);
  });

  it("reads the row from the details, and tolerates details of another shape", () => {
    expect(notBuiltRow(notBuilt("C5"))).toBe("C5");
    expect(notBuiltRow(new ApiError(NOT_BUILT, "x", 501, undefined, "nope"))).toBeUndefined();
    expect(notBuiltRow(new ApiError(NOT_BUILT, "x", 501))).toBeUndefined();
  });
});

describe("mandateFor", () => {
  it("lends a mandate only to a screen of the same kind of data", () => {
    const sample = { data: FIXTURE_RULES, preview: true };
    const live = { data: { ...FIXTURE_RULES, mandate: { ...FIXTURE_RULES.mandate!, currency: "USD" } }, preview: false };
    expect(mandateFor(sample, true)?.currency).toBe("INR");
    expect(mandateFor(sample, false)).toBeUndefined();
    expect(mandateFor(live, false)?.currency).toBe("USD");
    expect(mandateFor(live, true)).toBeUndefined();
    expect(mandateFor(undefined, false)).toBeUndefined();
  });
});

describe("mergeDecisionPages", () => {
  const page = (queue: "open" | "blocked", ids: string[], blockIds: string[], nextCursor?: string, waiting: string[] = []) => ({
    preview: false,
    data: {
      queue,
      decisions: ids.map((id) => ({ id }) as never),
      blocks: blockIds.map((id) => ({ id }) as never),
      waiting: waiting.map((id) => ({ id }) as never),
      counts: { open: ids.length, done: 0, blocked: blockIds.length, waiting: ids.length, approved: 0, not_now: 0, by_peakhour: 0 },
      ...(nextCursor ? { nextCursor } : {}),
    },
  });

  it("★keeps every page's decisions AND blocks, in order, and the newest page's counts and cursor", () => {
    const m = mergeDecisionPages({ pages: [page("open", ["a", "b"], [], "c1"), page("open", ["c"], [], undefined)] });
    expect(m.data.decisions.map((d) => d.id)).toEqual(["a", "b", "c"]);
    expect(m.data.counts.open).toBe(1);
    expect(m.hasMore).toBe(false);
    const b = mergeDecisionPages({ pages: [page("blocked", [], ["x"], "c1"), page("blocked", [], ["y"])] });
    expect(b.data.blocks.map((x) => x.id)).toEqual(["x", "y"]);
  });

  it("★the changes waiting for review ride the FIRST page only: later pages never add or repeat them", () => {
    const m = mergeDecisionPages({ pages: [page("open", ["a"], [], "c1", ["w1", "w2"]), page("open", ["b"], [], undefined, [])] });
    expect(m.data.waiting.map((w) => w.id)).toEqual(["w1", "w2"]);
  });
});

describe("the decisions client", () => {
  afterEach(() => vi.restoreAllMocks());

  it("asks for a queue, with the cursor and limit only when given", async () => {
    const get = vi.spyOn(api, "get").mockResolvedValue({});
    await growthV2Api.decisions("open");
    await growthV2Api.decisions("done", { cursor: "abc_1", limit: 5 });
    await growthV2Api.decisions("blocked");
    expect(get.mock.calls.map((c) => c[0])).toEqual([
      "/v1/growth/v2/decisions?status=open",
      "/v1/growth/v2/decisions?status=done&cursor=abc_1&limit=5",
      "/v1/growth/v2/decisions?status=blocked",
    ]);
  });

  it("answers a decision at its own route, and asks about it at /ask with the question", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({});
    await growthV2Api.decide("d 1", "undo");
    await growthV2Api.ask("d1", "Why?");
    expect(post.mock.calls).toEqual([["/v1/growth/v2/decisions/d%201/undo"], ["/v1/growth/v2/decisions/d1/ask", { question: "Why?" }]]);
  });

  it("MR-F3: an approve of a launch that fit several ad accounts carries the picked account, and no other answer has a body", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({});
    await growthV2Api.decide("d1", "approve", "act_222");
    await growthV2Api.decide("d1", "approve");
    expect(post.mock.calls).toEqual([["/v1/growth/v2/decisions/d1/approve", { adAccountId: "act_222" }], ["/v1/growth/v2/decisions/d1/approve"]]);
  });

  it("★a preview only on 501 NOT_BUILT: the sample for that queue, and a 500 reaches the caller", async () => {
    const preview = await loadOrPreview(async () => Promise.reject(notBuilt("H2")), () => previewDecisions("done"));
    expect(preview.preview).toBe(true);
    expect(preview.data.queue).toBe("done");
    const boom = new ApiError("INTERNAL", "boom", 500);
    await expect(loadOrPreview(async () => Promise.reject(boom), () => previewDecisions("open"))).rejects.toBe(boom);
  });
});
