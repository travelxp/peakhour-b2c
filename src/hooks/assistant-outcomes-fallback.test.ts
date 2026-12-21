import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { outcomesWithFallback } from "./use-commerce-console";

describe("the assistant outcomes read under the 30-day window (STOCK30)", () => {
  it("asks for 30 and uses the answer", async () => {
    const read = vi.fn(async (d: number) => ({ days: d }));
    expect(await outcomesWithFallback(read, 30)).toEqual({ days: 30 });
    expect(read).toHaveBeenCalledTimes(1);
  });
  it("an api that still refuses 30 is asked for 28, and the answer carries its own days", async () => {
    const read = vi.fn(async (d: number) => {
      if (d === 30) throw new ApiError("BAD_WINDOW", "window is 7 or 28.", 400);
      return { days: d };
    });
    expect(await outcomesWithFallback(read, 30)).toEqual({ days: 28 });
  });
  it("any other failure is a failure, not a quiet 28", async () => {
    const read = vi.fn(async () => { throw new ApiError("X", "down", 503); });
    await expect(outcomesWithFallback(read, 30)).rejects.toThrow("down");
    const seven = vi.fn(async () => { throw new ApiError("BAD_WINDOW", "no", 400); });
    await expect(outcomesWithFallback(seven, 7)).rejects.toThrow("no");
  });
});
