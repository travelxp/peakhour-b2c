// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { CampaignPlan } from "@/lib/api/campaign-plan";
import { STASH_MAX_AGE_MS, abortScopeChange, beginScopeChange, clearAllPlanStashes, scopeEpoch, clearStashes, readStashes, stashEdits, stashScope } from "./plan-stash";

const plan = (name: string) => ({ id: "p1", name }) as CampaignPlan;
const kept = (n: string) => ({ base: plan("b"), mine: plan(n) });
const NOW = 1_000_000_000_000;

beforeEach(() => sessionStorage.clear());

describe("scope epoch", () => {
  it("two overlapping switches that fail out of order leave the later epoch in place", () => {
    const a = beginScopeChange();
    const b = beginScopeChange();
    abortScopeChange(a); // A fails first: B is still in flight
    expect(scopeEpoch()).toBe(b.mine);
    abortScopeChange(b);
    expect(scopeEpoch()).toBe(b.before);
  });
  it("a single failed switch gives the epoch back", () => {
    const was = scopeEpoch();
    const a = beginScopeChange();
    expect(scopeEpoch()).not.toBe(was);
    abortScopeChange(a);
    expect(scopeEpoch()).toBe(was);
  });
});

describe("plan stashes", () => {
  it("are scoped to the user, org and business: another person reads none of them", () => {
    const a = stashScope("u1", "o1", "b1"), other = stashScope("u2", "o1", "b1"), otherOrg = stashScope("u1", "o2", "b1");
    stashEdits(a, kept("mine"), "v1", [], NOW);
    expect(readStashes(a, "p1", NOW)).toHaveLength(1);
    expect(readStashes(other, "p1", NOW)).toEqual([]);
    expect(readStashes(otherOrg, "p1", NOW)).toEqual([]);
    expect(stashScope(undefined, "o1", "b1")).toBeNull();
    stashEdits(null, kept("x"), "v2", [], NOW); // no identity: nothing is kept
    expect(sessionStorage.length).toBe(1);
  });
  it("come back newest edit first, by the edit time and not the write order", () => {
    const s = stashScope("u1", "o1", "b1");
    stashEdits(s, kept("newer"), "v1", [], NOW - 10); // written first, edited last
    stashEdits(s, kept("older"), "v2", [], NOW - 500);
    expect(readStashes(s, "p1", NOW).map((f) => f.kept.mine.name)).toEqual(["newer", "older"]);
  });
  it("older than the max age are ignored and removed; the age counts from the last edit", () => {
    const s = stashScope("u1", "o1", "b1");
    stashEdits(s, kept("stale"), "v1", [], NOW - STASH_MAX_AGE_MS - 1);
    stashEdits(s, kept("fresh"), "v2", [], NOW - STASH_MAX_AGE_MS + 1000);
    expect(readStashes(s, "p1", NOW).map((f) => f.kept.mine.name)).toEqual(["fresh"]);
    expect(sessionStorage.length).toBe(1);
  });
  it("clearStashes removes only the named visits; clearAllPlanStashes removes every plan-unsaved key and no other", () => {
    const s = stashScope("u1", "o1", "b1");
    stashEdits(s, kept("a"), "v1", [], NOW);
    stashEdits(s, kept("b"), "v2", [], NOW);
    clearStashes(s, "p1", ["v1"]);
    expect(readStashes(s, "p1", NOW).map((f) => f.sid)).toEqual(["v2"]);
    sessionStorage.setItem("keep", "1");
    clearAllPlanStashes();
    expect(Object.keys(sessionStorage)).toEqual(["keep"]);
  });
});
