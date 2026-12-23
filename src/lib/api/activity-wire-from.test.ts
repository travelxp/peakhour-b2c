import { describe, expect, it, vi } from "vitest";

const get = vi.fn().mockResolvedValue({});
vi.mock("@/lib/api", () => ({ api: { get: (...a: unknown[]) => get(...a) } }));
const wire = await import("./activity-wire");

describe("FIGS: every Activity read sends the printed start day (from)", () => {
  it("Behind the scenes (upkeep) and 'Show the 14' (group) carry it, and carry nothing when none is set", async () => {
    await wire.getUpkeep(30, "2026-11-06");
    expect(get.mock.calls.at(-1)![1]).toMatchObject({ from: "2026-11-06" });
    await wire.getGroupDetail("resolved_day:2026-12-01:x", 30, "2026-11-06");
    expect(get.mock.calls.at(-1)![1]).toEqual({ id: "resolved_day:2026-12-01:x", days: "30", from: "2026-11-06" });
    await wire.getGroupDetail("g", 30);
    expect(get.mock.calls.at(-1)![1]).toEqual({ id: "g", days: "30" });
  });
});
