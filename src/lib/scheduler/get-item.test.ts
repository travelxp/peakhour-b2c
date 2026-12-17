import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ calls: [] as Array<{ path: string; params?: Record<string, string> }> }));
vi.mock("@/lib/api", () => ({ api: { get: async (path: string, params?: Record<string, string>) => { h.calls.push({ path, params }); return { item: {} }; } } }));

const { scheduler } = await import("./client");

describe("scheduler.getItem: one item by id", () => {
  it("asks for the item on the channel named, and encodes the id", async () => {
    await scheduler.getItem("a/b", "tiktok");
    expect(h.calls[0]).toEqual({ path: "/v1/scheduler/items/a%2Fb", params: { channel: "tiktok" } });
  });
  it("names no channel when none is given", async () => {
    await scheduler.getItem("abc");
    expect(h.calls[1]).toEqual({ path: "/v1/scheduler/items/abc", params: undefined });
  });
});
