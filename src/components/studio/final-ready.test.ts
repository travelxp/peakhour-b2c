import { describe, expect, it } from "vitest";
import { finalIsReady, wordsSettled } from "./creative-workspace";
import { shortlistStep } from "./shortlist-page";

describe("finalIsReady (all four steps ticked)", () => {
  it("only when a final is ready", () => {
    expect(finalIsReady({ status: "has_final", finals: [] })).toBe(true);
    expect(finalIsReady({ status: "previews_ready", finals: [{ state: "ready" }] })).toBe(true);
    for (const state of ["queued", "making", "checking", "blocked", "failed"]) expect(finalIsReady({ status: "previews_ready", finals: [{ state }] })).toBe(false);
    expect(finalIsReady({ status: "previews_ready", finals: [] })).toBe(false);
  });
});

describe("the Shortlist's step", () => {
  it("is 3 while it is empty or loading, 4 once something waits", () => {
    expect(shortlistStep(0)).toBe(3);
    expect(shortlistStep(1)).toBe(4);
  });
});

describe("wordsSettled (a words post is done)", () => {
  const view = (lookApproved: boolean, sent: unknown[] = []) => ({ approval: { lookApproved }, previews: sent.map((x) => ({ sent: x as never })) });
  it("an approved option, or one that went out", () => {
    expect(wordsSettled(view(true))).toBe(true);
    expect(wordsSettled(view(false, [{ posted: ["facebook"], scheduled: [], inAd: false }]))).toBe(true);
    expect(wordsSettled(view(false, [{ posted: [], scheduled: ["instagram"], inAd: false }]))).toBe(true);
    expect(wordsSettled(view(false, [{ posted: [], scheduled: [], inAd: true }]))).toBe(true);
  });
  it("not while nothing is approved or sent", () => {
    expect(wordsSettled(view(false))).toBe(false);
    expect(wordsSettled(view(false, [null, { posted: [], scheduled: [], inAd: false }]))).toBe(false);
  });
});
