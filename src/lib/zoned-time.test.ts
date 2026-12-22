import { describe, expect, it } from "vitest";
import { formatWall, slotInZone, timeOfDayInZone, wallToInstant } from "./zoned-time";

describe("zoned-time", () => {
  it("names the instant of a wall time in a zone, across a daylight change", () => {
    expect(wallToInstant("2026-03-08T01:30", "America/New_York")).toBe("2026-03-08T06:30:00.000Z");
    expect(wallToInstant("2026-03-08T03:30", "America/New_York")).toBe("2026-03-08T07:30:00.000Z");
  });
  it("a time the clocks skip lands just after the gap, the same way west and east of UTC", () => {
    // New York, 8 Mar 2026: 02:30 does not exist, it is read as 03:30 EDT (07:30Z)
    expect(wallToInstant("2026-03-08T02:30", "America/New_York")).toBe("2026-03-08T07:30:00.000Z");
    // London, 29 Mar 2026: 01:30 does not exist, it is read as 02:30 BST (01:30Z)
    expect(wallToInstant("2026-03-29T01:30", "Europe/London")).toBe("2026-03-29T01:30:00.000Z");
    // India has no gap
    expect(wallToInstant("2026-03-08T02:30", "Asia/Kolkata")).toBe("2026-03-07T21:00:00.000Z");
  });
  it("a time that happens twice is the earlier one", () => {
    // New York, 1 Nov 2026: 01:30 happens twice; the first is 01:30 EDT = 05:30Z
    expect(wallToInstant("2026-11-01T01:30", "America/New_York")).toBe("2026-11-01T05:30:00.000Z");
  });
  it("shows a wall time as written, whatever zone the machine is in", () => {
    expect(formatWall("2026-12-19T09:00", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }, "en-US")).toBe("Sat, Dec 19, 9:00 AM");
    expect(formatWall("2026-12-19T09:00", { weekday: "short", day: "numeric", month: "short" }, "en-GB")).toBe("Sat 19 Dec");
    expect(formatWall("nonsense", {})).toBeNull();
  });
  const now = new Date("2026-12-17T08:00:00Z"); // Thursday
  it("moves a weekly slot from the business's clock to the team's", () => {
    // Tue 7 pm UTC is Wed 12:30 am in India
    expect(slotInZone({ dayOfWeek: 2, hour: 19 }, "UTC", "Asia/Kolkata", now)).toBe("Wed 12:30 am");
    expect(slotInZone({ dayOfWeek: 2, hour: 19 }, "UTC", "UTC", now)).toBe("Tue 7 pm");
  });
  it("moves a time of day", () => {
    expect(timeOfDayInZone({ hour: 8, minute: 0 }, "UTC", "Asia/Kolkata", now)).toBe("1:30 pm");
  });
});
