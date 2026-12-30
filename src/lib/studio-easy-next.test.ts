import { describe, expect, it } from "vitest";
import type { CreativeView } from "@/lib/api/creative-studio";
import { easyNext, GAP_GRACE_MS, type EasyNextInput } from "./studio-easy";

/** The one decision of the simple Make page: what is shown, what is posted, what is missing, whether to keep reading, and whether the work may be forgotten. */

type Obj = Record<string, unknown>;
const ad = (over: Obj = {}) => ({ stage: "done", needsReset: false, opened: { words: false, product: false }, ...over });
const preview = (id: string, over: Obj = {}) => ({ id, state: "ready", ad: ad(), ...over });
const final = (previewId: string, state = "ready") => ({ id: `f-${previewId}`, previewId, state });
const view = (over: Obj = {}) =>
  ({ id: "c1", status: "previews_ready", brief: { style: "ad" }, previews: [preview("v1"), preview("v2")], finals: [], versions: [], jobs: [], lastPress: null, ...over }) as unknown as CreativeView;
const sentAll = view({ status: "has_final", previews: [preview("v1", { state: "final_ready" }), preview("v2")], finals: [final("v1")], versions: [{ finalId: "f-v1", state: "scheduled" }] });
const posting = view({ status: "has_final", previews: [preview("v1", { state: "final_ready" }), preview("v2", { state: "final_ready" })], finals: [final("v2"), final("v1")] });
const gap = view({ previews: [preview("v1", { ad: ad({ opened: { words: true, product: false } }) }), preview("v2")] });

const at = (over: Partial<EasyNextInput> = {}) => easyNext({ view: view(), editing: null, posting: null, picking: false, busy: false, adsOn: true, now: 1_000_000, ...over });

describe("the stage", () => {
  it.each<[string, Partial<EasyNextInput>, string]>([
    ["nothing read", { view: undefined }, "start"],
    ["ads ready", {}, "pick"],
    ["finals ready", { view: posting }, "post"],
    ["all sent, nothing open", { view: sentAll }, "start"],
    ["all sent while posting", { view: sentAll, posting: ["f-v1"] }, "post"],
    ["all sent while a press is on its way", { view: sentAll, busy: true }, "post"],
    ["all sent, editing an ad that can be edited", { view: sentAll, editing: "v2" }, "post"],
    ["back from a linked Edit screen", { view: sentAll, picking: true }, "pick"],
    ["back from a linked Edit screen with finals to post", { view: { ...posting, previews: [...posting.previews, preview("v3")] } as CreativeView, picking: true }, "pick"],
    ["a job that goes on to a final", { view: view({ jobs: [{ kind: "open_words", then: "final", pictures: [{ id: "v1" }] }] }) }, "finalizing"],
    ["between the words being set and the final", { view: gap, using: ["v1"] }, "finalizing"],
  ])("%s", (_, input, stage) => expect(at(input).stage).toBe(stage));
});

describe("forgetting the work", () => {
  it.each<[string, Partial<EasyNextInput>, boolean]>([
    ["all sent", { view: sentAll }, true],
    ["not while a press is on its way", { view: sentAll, busy: true }, false],
    ["not while posting", { view: sentAll, posting: ["f-v1"] }, false],
    ["not while an ad is edited", { view: sentAll, editing: "v2" }, false],
    ["yes when the ad edited is already final", { view: sentAll, editing: "v1" }, true],
    ["not while looking at the ads left", { view: sentAll, picking: true }, false],
    ["a linked creative that is not there", { view: undefined, gone: true, fromCreative: true }, true],
  ])("%s", (_, input, clear) => expect(at(input).clearSession).toBe(clear));
});

describe("what is edited and posted", () => {
  it("drops an edit that matches no ad that can be edited, but not while a press is on its way", () => {
    expect(at({ editing: "nope" }).editing).toBeNull();
    expect(at({ view: sentAll, editing: "v1" }).editing).toBeNull();
    expect(at({ editing: "v1" }).editing).toBe("v1");
    expect(at({ editing: "nope", busy: true }).editing).toBe("nope");
    expect(at({ view: undefined, editing: "v1" }).editing).toBe("v1");
  });

  it("fixes the posted ads once, in the order shown, only the used ones when known", () => {
    expect(at({ view: posting }).posting).toEqual(["f-v1", "f-v2"]);
    expect(at({ view: posting, using: ["v2"] }).posting).toEqual(["f-v2"]);
    const held = ["f-v2"];
    expect(at({ view: posting, posting: held }).posting).toBe(held);
  });

  it("lets go of them while an ad is still on its way", () => {
    const making = view({ status: "has_final", previews: [preview("v1", { state: "finalizing" }), preview("v2", { state: "final_ready" })], finals: [final("v1", "making"), final("v2")] });
    expect(at({ view: making, using: ["v1", "v2"], posting: ["f-v2"] }).posting).toBeNull();
  });
});

describe("the gap between the words being set and the final", () => {
  it("is on the way, keeps reading, and is timed from when it is first seen", () => {
    const first = at({ view: gap, using: ["v1"] });
    expect(first.missed).toEqual([]);
    expect(first.poll).toBe(true);
    expect(first.stamp).toEqual(["v1"]);
    const later = at({ view: gap, using: ["v1"], gapSince: { v1: 1_000_000 - 1000 } });
    expect(later.stamp).toEqual([]);
    expect(later.poll).toBe(true);
  });

  it("ends after the grace, and then says the ad was not made though its words were charged", () => {
    const over = at({ view: gap, using: ["v1"], gapSince: { v1: 1_000_000 - GAP_GRACE_MS - 1 } });
    expect(over.stage).toBe("pick");
    expect(over.poll).toBe(false);
    expect(over.missed).toEqual([{ id: "v1", why: "never", wordsSet: true }]);
  });

  it("is not a gap for an ad that was refused", () => {
    const got = at({ view: gap, using: ["v1"], refused: { ids: ["v1"], message: "No." } });
    expect(got.poll).toBe(false);
    expect(got.missed[0]!.why).toBe("refused");
  });
});

describe("a final refused after the words were set", () => {
  const refused = view({ ...gap, lastPress: { kind: "open_words", state: "done", failed: 0, finalRefused: { code: "CREDITS_EXHAUSTED", message: "no" } } });
  it("is named at once with its reason, not waited for", () => {
    const n = at({ view: refused, using: ["v1"] });
    expect(n.stage).toBe("pick");
    expect(n.poll).toBe(false);
    expect(n.missed).toEqual([{ id: "v1", why: "finalRefused", code: "CREDITS_EXHAUSTED", message: "no", wordsSet: true }]);
  });
  it("is still waited for while a later open goes on to its final", () => {
    const running = view({ ...refused, jobs: [{ kind: "open_words", then: "final" }] });
    expect(at({ view: running, using: ["v1"] }).stage).toBe("finalizing");
  });
});
