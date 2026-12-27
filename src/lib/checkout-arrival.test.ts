/**
 * The checkout return runs ONCE per session id in a page load. WHAT ONLY THESE TESTS CAN GET WRONG: a remount that runs the arrival (and confirms) twice because the storage read said nothing, or because
 * there is no storage at all; and a reload in the middle of the wait that does NOT arrive.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { claimArrival, finishArrival, resetArrivals } from "./checkout-arrival";

function memory(over: Partial<Pick<Storage, "getItem" | "setItem">> = {}) {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    ...over,
  };
}

beforeEach(() => resetArrivals());

describe("claimArrival", () => {
  it("the first claim runs, a remount in the same page load skips, and a finished arrival only cleans", () => {
    const s = memory();
    expect(claimArrival(s, "cs_1")).toBe("run");
    expect(claimArrival(s, "cs_1")).toBe("skip");
    finishArrival(s, "cs_1");
    expect(claimArrival(s, "cs_1")).toBe("clean");
  });
  it("a reload mid-wait (marker started, nothing running it in this page load) arrives again", () => {
    const s = memory();
    expect(claimArrival(s, "cs_2")).toBe("run");
    resetArrivals();
    expect(claimArrival(s, "cs_2")).toBe("run");
  });
  it("★a remount skips WHENEVER this page load is running it and the marker is not done: a storage that reads nothing, throws, or is absent", () => {
    const blind = memory({ getItem: () => null });
    expect(claimArrival(blind, "cs_3")).toBe("run");
    expect(claimArrival(blind, "cs_3")).toBe("skip");
    const throwing = memory({
      getItem: () => {
        throw new Error("blocked");
      },
    });
    expect(claimArrival(throwing, "cs_4")).toBe("run");
    expect(claimArrival(throwing, "cs_4")).toBe("skip");
    expect(claimArrival(null, "cs_5")).toBe("run");
    expect(claimArrival(null, "cs_5")).toBe("skip");
  });
  it("another session id is its own arrival", () => {
    const s = memory();
    expect(claimArrival(s, "cs_6")).toBe("run");
    expect(claimArrival(s, "cs_7")).toBe("run");
  });
});
