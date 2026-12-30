import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { gotNoAnswer } from "@/lib/studio-flow";
import { holdOnItsWay, isOnItsWay, withTimeLimit } from "./studio-on-the-way";

afterEach(() => vi.useRealTimers());

describe("what is on its way", () => {
  it("is held by business and preview until let go", () => {
    const qc = new QueryClient();
    holdOnItsWay(qc, "b1", ["v1"], true);
    expect(isOnItsWay(qc, "b1", "v1")).toBe(true);
    expect(isOnItsWay(qc, "b2", "v1")).toBe(false);
    expect(isOnItsWay(qc, "b1", "v2")).toBe(false);
    holdOnItsWay(qc, "b1", ["v1"], false);
    expect(isOnItsWay(qc, "b1", "v1")).toBe(false);
  });
});

describe("a request with a time limit", () => {
  it("is a lost answer once the limit passes", async () => {
    vi.useFakeTimers();
    const caught = withTimeLimit(new Promise<never>(() => {}), 1000).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1001);
    expect(gotNoAnswer(await caught)).toBe(true);
  });

  it("is the answer when it comes in time", async () => {
    await expect(withTimeLimit(Promise.resolve(1), 1000)).resolves.toBe(1);
    await expect(withTimeLimit(Promise.reject(new Error("no")), 1000)).rejects.toThrow("no");
  });
});
