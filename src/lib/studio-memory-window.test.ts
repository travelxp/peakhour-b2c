import { describe, expect, it } from "vitest";
import { TREND_MAX_WINDOW_DAYS, trendWindowOf } from "./studio-memory";

describe("trendWindowOf", () => {
  it("leaves a window the api takes as it is", () => {
    expect(trendWindowOf({ from: "2026-11-01", to: "2026-11-28", days: 28 })).toEqual({ from: "2026-11-01", to: "2026-11-28", days: 28 });
    const edge = trendWindowOf({ from: "2025-12-22", to: "2026-12-22", days: TREND_MAX_WINDOW_DAYS });
    expect(edge.days).toBe(366);
    expect(edge.from).toBe("2025-12-22");
  });
  it("★a longer typed window is read as its last 366 days, so the api never refuses it", () => {
    const w = trendWindowOf({ from: "2020-01-01", to: "2026-12-22", days: 2548 });
    expect(w).toEqual({ from: "2025-12-22", to: "2026-12-22", days: 366 });
    expect((Date.parse(`${w.to}T00:00:00Z`) - Date.parse(`${w.from}T00:00:00Z`)) / 86_400_000 + 1).toBe(366);
  });
});
