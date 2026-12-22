import { describe, it, expect } from "vitest";
import { bestTimeLine, type BestTimeView } from "./best-times";

const view = (over: Partial<BestTimeView> = {}): BestTimeView => ({ channel: "linkedin", source: "own", timezone: "Asia/Kolkata", label: "Tue 7 pm", scoredPosts: 31, ...over });

/** The words under a channel's time in the composer: the business's own best time and how many posts it comes from, or the typical one, said as typical. */
describe("bestTimeLine: the slot's own evidence (TZONE)", () => {
  it("says how many posts the chosen slot rests on, not the total", () => {
    expect(bestTimeLine(view({ scoredPosts: 50, bestPosts: 2 }))).toBe("Your best time on LinkedIn: Tue 7 pm (from 2 posts at this time)");
    expect(bestTimeLine(view({ scoredPosts: 50, bestPosts: 1 }))).toBe("Your best time on LinkedIn: Tue 7 pm (from 1 post at this time)");
  });
});

describe("bestTimeLine", () => {
  it("own: names the day and hour and the number of posts it comes from", () => {
    expect(bestTimeLine(view())).toBe("Your best time on LinkedIn: Tue 7 pm (from your last 31 posts)");
  });

  it("one post reads as one post", () => {
    expect(bestTimeLine(view({ scoredPosts: 1 }))).toBe("Your best time on LinkedIn: Tue 7 pm (from your last post)");
  });

  it("typical: says typical and gives no count", () => {
    expect(bestTimeLine(view({ source: "typical", label: "8 am", scoredPosts: 3 }))).toBe("Typical best time on LinkedIn: 8 am");
  });

  it("nothing to say is no line, never a made-up time", () => {
    expect(bestTimeLine(undefined)).toBeNull();
    expect(bestTimeLine(view({ label: null, source: "typical" }))).toBeNull();
  });

  it("names a channel as it is written", () => {
    expect(bestTimeLine(view({ channel: "x", label: "Fri 9 am", scoredPosts: 6 }))).toMatch(/^Your best time on X: Fri 9 am/);
  });

  it("says whose clock it is when the composer shows another zone", () => {
    expect(bestTimeLine(view(), "America/New_York")).toBe("Your best time on LinkedIn: Tue 7 pm (from your last 31 posts, Asia/Kolkata time)");
    expect(bestTimeLine(view(), "Asia/Kolkata")).toBe("Your best time on LinkedIn: Tue 7 pm (from your last 31 posts)");
  });

  it("shows the time on the team's clock and never names UTC", () => {
    const now = new Date("2026-12-17T08:00:00Z");
    // the business has no zone of its own (UTC), the team works on India time: 8 am typical is 1:30 pm there, Tue 7 pm is Wed 12:30 am
    const typical = view({ source: "typical", timezone: "UTC", label: "8 am", typical: [{ hour: 8, minute: 0 }], best: null });
    expect(bestTimeLine(typical, "Asia/Kolkata", now)).toBe("Typical best time on LinkedIn: 1:30 pm");
    const own = view({ timezone: "UTC", label: "Tue 7 pm", best: { dayOfWeek: 2, hour: 19 } });
    expect(bestTimeLine(own, "Asia/Kolkata", now)).toBe("Your best time on LinkedIn: Wed 12:30 am (from your last 31 posts)");
    expect(bestTimeLine(typical, "Asia/Kolkata", now)).not.toMatch(/UTC/);
  });

  it("Create names the clock in a few words, after the converted time", () => {
    const now = new Date("2026-12-17T08:00:00Z");
    const typical = view({ source: "typical", timezone: "UTC", label: "8 am", typical: [{ hour: 8, minute: 0 }], best: null });
    expect(bestTimeLine(typical, "Asia/Kolkata", now, true)).toBe("Typical best time on LinkedIn: 1:30 pm India time");
    expect(bestTimeLine(view({ timezone: "America/New_York" }), "America/New_York", now, true)).toBe("Your best time on LinkedIn: Tue 7 pm New York time (from your last 31 posts)");
    // the calendar's own use is unchanged: no zone words
    expect(bestTimeLine(typical, "Asia/Kolkata", now)).toBe("Typical best time on LinkedIn: 1:30 pm");
  });

  it("never says 'from your last 0 posts'", () => {
    expect(bestTimeLine(view({ scoredPosts: 0 }))).toBe("Your best time on LinkedIn: Tue 7 pm");
  });
});
