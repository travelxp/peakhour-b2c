import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ listPlans: vi.fn(), getItem: vi.fn() }));
vi.mock("@/lib/scheduler/client", () => ({ scheduler: { listPlans: h.listPlans, getItem: h.getItem } }));
const { wordpressSent } = await import("./wp-sent");

const DAY = 86_400_000;
beforeEach(() => h.listPlans.mockReset().mockResolvedValue({ plans: [], nextCursor: null }));
afterEach(() => vi.useRealTimers());

describe("the calendar look for a draft's WordPress post", () => {
  it("starts the day before the draft was made, or 90 days back when its id does not say", async () => {
    const made = Date.UTC(2026, 0, 10);
    await wordpressSent(`${(made / 1000).toString(16)}0000000000000000`);
    expect(h.listPlans.mock.calls[0]![0].from.getTime()).toBe(made - DAY);
    const now = Date.UTC(2026, 11, 27);
    await wordpressSent("b1", null, now);
    expect(h.listPlans.mock.calls[1]![0].from.getTime()).toBe(now - 90 * DAY);
  });

  it("gives up after 15 seconds for the whole look, and asks for no further page", async () => {
    vi.useFakeTimers();
    h.listPlans.mockImplementation(() => new Promise((r) => setTimeout(() => r({ plans: [], nextCursor: "c" }), 6_000)));
    let answer: string | undefined;
    void wordpressSent("b1").then((a) => (answer = a));
    await vi.advanceTimersByTimeAsync(15_000);
    expect(answer).toBe("unread");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.listPlans).toHaveBeenCalledTimes(3);
  });
});
