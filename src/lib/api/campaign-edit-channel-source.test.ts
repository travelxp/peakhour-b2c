import { describe, expect, it, vi } from "vitest";

const get = vi.fn(async (...args: unknown[]) => ({ changes: [] as unknown[], args }));
vi.mock("@/lib/api", () => ({ api: { get: (...a: unknown[]) => get(...a), post: vi.fn() }, ApiError: class extends Error {} }));
const { whoOf, campaignEditApi } = await import("./campaign-edit");

describe("a change made in the channel's own ads manager", () => {
  it("is credited to that manager, never to You or A teammate", () => {
    expect(whoOf({ source: "channel", mine: undefined }, "Meta Ads Manager")).toBe("Meta Ads Manager");
    expect(whoOf({ source: "channel" })).toBe("The channel");
    expect(whoOf({ source: "person", mine: true })).toBe("You");
  });
  it("the Changes read carries the ad account, which the sync needs for Meta", async () => {
    await campaignEditApi.changes("meta", "120", "act_1");
    expect(String(get.mock.calls.at(-1)![0])).toContain("/changes?account=act_1");
    await campaignEditApi.changes("google", "777");
    expect(String(get.mock.calls.at(-1)![0])).toMatch(/\/changes$/);
  });
});
