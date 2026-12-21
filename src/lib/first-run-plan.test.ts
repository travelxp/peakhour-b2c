import { describe, expect, it } from "vitest";
import type { DraftLine, DraftOffer, FirstRunDraftResponse } from "@/lib/api/growth-v2";
import { confirmSentence, outcomeEstimate } from "@/lib/first-run-plan";
import type { FirstRunAnswers } from "@/lib/growth-v2-firstrun";

const offer = (kind: DraftOffer["kind"], value: number, optimizeFor: "count" | "value" = "count"): DraftOffer => ({ kind, source: "orders", optimizeFor, label: kind, focusSuggestions: [], defaultTarget: optimizeFor === "value" ? { kind: "roas", value } : { kind: "cost_per_outcome", value, low: 1, high: 9999, currency: "INR" }, targetSource: "playbook" }) as DraftOffer;
const line = (id: string, o: DraftOffer, min?: number): DraftLine => ({ id, label: id, matched: true, score: 1, why: "x", offers: [o], locked: [], ...(min ? { minMonthlyBudget: min } : {}) }) as DraftLine;
const draft = (over: Partial<FirstRunDraftResponse> = {}): FirstRunDraftResponse =>
  ({ alreadyActive: false, currency: "INR", timeZone: { value: "Asia/Kolkata" }, offers: [offer("sales", 550)], locked: [], askAboutStores: false, playbook: { id: "p", version: 1, title: "D2C" }, channels: [{ platform: "meta", role: "lead", monthlyShare: 0.55, reason: "", connected: true, startingFrom: { layer: "playbook", label: "D2C" } }, { platform: "google_ads", role: "test", monthlyShare: 0.45, reason: "", connected: false, startingFrom: { layer: "playbook", label: "D2C" } }], ceilingBands: { currency: "INR", bands: [] }, excludedByGuardrails: [], ...over }) as FirstRunDraftResponse;
const answers = (over: Partial<FirstRunAnswers> = {}): FirstRunAnswers => ({ ceiling: "70000", goals: {}, campaigns: {}, ...over }) as FirstRunAnswers;

describe("if every result costs your most", () => {
  it("one goal: the ceiling over the target, rounded down", () => {
    expect(outcomeEstimate(draft(), answers()).words).toBe("about 127 orders");
    expect(outcomeEstimate(draft(), answers({ target: "700" })).words).toBe("about 100 orders");
  });
  it("one goal of one: singular", () => {
    expect(outcomeEstimate(draft(), answers({ ceiling: "600", target: "550" })).words).toBe("about 1 order");
  });
  it("two goals: each its share, in the design's words (about 100 orders and 14 leads)", () => {
    const d = draft({ lines: [line("spices", offer("sales", 550), 56000), line("gifting", offer("leads", 1000), 14000)] });
    expect(outcomeEstimate(d, answers({ ceiling: "70000" })).words).toBe("about 101 orders and 14 leads");
    // the merchant's own split moves it
    expect(outcomeEstimate(d, answers({ ceiling: "70000", shares: { spices: "50", gifting: "50" } })).words).toBe("about 63 orders and 35 leads");
  });
  it("says nothing until every number it rests on is readable: no ceiling, a half-typed target, a share that is not a number", () => {
    expect(outcomeEstimate(draft(), answers({ ceiling: "" })).words).toBeUndefined();
    expect(outcomeEstimate(draft(), answers({ target: "" })).words).toBeUndefined();
    const d = draft({ lines: [line("a", offer("sales", 550)), line("b", offer("leads", 1000))] });
    expect(outcomeEstimate(d, answers({ shares: { a: "50", b: "x" } })).words).toBeUndefined();
  });
  it("a goal measured by return is left out, never shown as 0; with only that goal there is no sentence", () => {
    const d = draft({ lines: [line("a", offer("sales", 550)), line("b", offer("sales", 4, "value"))] });
    expect(outcomeEstimate(d, answers({ shares: { a: "50", b: "50" } })).words).toBe("about 63 orders");
    expect(outcomeEstimate(draft({ offers: [offer("sales", 4, "value")] }), answers()).words).toBeUndefined();
  });
});

describe("the confirm sentence", () => {
  it("the most it may spend and the channels in the apps' names, connected ones first", () => {
    expect(confirmSentence(draft(), answers())).toEqual({ amount: "₹70,000", channels: "Instagram and Facebook" });
    expect(confirmSentence(draft({ channels: draft().channels.map((c) => ({ ...c, connected: true })) }), answers())!.channels).toBe("Instagram, Facebook and Google");
  });
  it("with nothing connected it names the plan's channels", () => {
    const d = draft({ channels: draft().channels.map((c) => ({ ...c, connected: false })) });
    expect(confirmSentence(d, answers())!.channels).toBe("Instagram, Facebook and Google");
  });
  it("no ceiling, no sentence", () => {
    expect(confirmSentence(draft(), answers({ ceiling: "abc" }))).toBeUndefined();
  });
});
