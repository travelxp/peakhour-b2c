import { describe, expect, it, vi } from "vitest";

const post = vi.fn(async (...args: unknown[]) => ({ outcome: "unchanged", args }));
const get = vi.fn(async (...args: unknown[]) => ({ changes: [] as unknown[], args }));
vi.mock("@/lib/api", () => ({ api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) }, ApiError: class extends Error {} }));
const { whoOf, campaignEditApi } = await import("./campaign-edit");

describe("a change made in the channel's own ads manager", () => {
  it("is credited to that manager, never to You or A teammate", () => {
    expect(whoOf({ source: "channel", mine: undefined }, "Meta Ads Manager")).toBe("Meta Ads Manager");
    expect(whoOf({ source: "channel" })).toBe("The channel");
    expect(whoOf({ source: "person", mine: true })).toBe("You");
  });
  it("the Changes read is a plain GET (it never waits on a platform); the check is its own POST carrying the ad account", async () => {
    await campaignEditApi.changes("meta", "120");
    expect(String(get.mock.calls.at(-1)![0])).toMatch(/\/changes$/);
    await campaignEditApi.sync("meta", "120", "act_1");
    expect(String(post.mock.calls.at(-1)![0])).toMatch(/\/sync$/);
    expect(post.mock.calls.at(-1)![1]).toEqual({ account: "act_1" });
    await campaignEditApi.sync("google", "777");
    expect(post.mock.calls.at(-1)![1]).toEqual({});
  });
});
