import { describe, expect, it } from "vitest";
import { formatWall, slotInZone, timeOfDayInZone, wallToInstant } from "./zoned-time";

describe("zoned-time", () => {
  it("names the instant of a wall time in a zone, across a daylight change", () => {
    expect(wallToInstant("2026-03-08T01:30", "America/New_York")).toBe("2026-03-08T06:30:00.000Z");
    expect(wallToInstant("2026-03-08T03:30", "America/New_York")).toBe("2026-03-08T07:30:00.000Z");
  });
  it("shows a wall time as written, whatever zone the machine is in", () => {
    expect(formatWall("2026-12-19T09:00", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })).toBe("Sat, Dec 19, 9:00 AM");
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
