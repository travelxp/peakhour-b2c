import { describe, expect, it } from "vitest";
import { zoneLabel } from "./team-time-zone";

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
