import { describe, expect, it } from "vitest";
import { DEFAULT_TEAM_TIME_ZONE, holdTeamZoneFor, setTeamTimeZone, teamTimeZone, teamZoneFrom, zoneLabel } from "./team-time-zone";

describe("zoneLabel", () => {
  it("says a place in a few words", () => {
    expect(zoneLabel("Asia/Kolkata")).toBe("India time");
    expect(zoneLabel("Europe/London")).toBe("London time");
    expect(zoneLabel("America/New_York")).toBe("New York time");
    expect(zoneLabel("UTC")).toBe("UTC");
  });
  it("says a fixed-offset zone by its real offset, not the reversed Etc sign", () => {
    // "Etc/GMT+5" is five hours BEHIND UTC
    expect(zoneLabel("Etc/GMT+5")).toBe("GMT-5 time");
    expect(zoneLabel("Etc/GMT-3")).toBe("GMT+3 time");
  });
});

describe("holdTeamZoneFor", () => {
  it('"none" is not a business: it never resets the held zone; a different real business does', () => {
    holdTeamZoneFor("biz-a");
    setTeamTimeZone("Europe/London");
    holdTeamZoneFor("none");
    expect(teamTimeZone()).toBe("Europe/London");
    holdTeamZoneFor("biz-a");
    expect(teamTimeZone()).toBe("Europe/London");
    holdTeamZoneFor("biz-b");
    expect(teamTimeZone()).toBe("UTC");
  });
});

describe("one business zone (TZONE)", () => {
  it("the team hours' own zone never overrides the business zone", () => {
    expect(teamZoneFrom("Asia/Kolkata", "America/New_York")).toBe("America/New_York");
  });
  it("never India by default: an unknown zone is UTC, which the screens name", () => {
    expect(DEFAULT_TEAM_TIME_ZONE).toBe("UTC");
    expect(teamZoneFrom(null, null)).toBe("UTC");
    expect(teamZoneFrom("not/azone", undefined)).toBe("UTC");
    expect(zoneLabel(teamZoneFrom(null, null))).toBe("UTC");
  });
});
