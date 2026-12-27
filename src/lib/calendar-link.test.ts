import { describe, expect, it } from "vitest";
import { anchorFromAtParam } from "./calendar-link";

describe("anchorFromAtParam", () => {
  it("takes an ISO instant with Z or a numeric offset", () => {
    expect(anchorFromAtParam("2026-06-10T09:00:00.000Z")?.toISOString()).toBe("2026-06-10T09:00:00.000Z");
    expect(anchorFromAtParam("2026-06-10T14:30:00+05:30")?.toISOString()).toBe("2026-06-10T09:00:00.000Z");
  });
  it("refuses one with no offset (it would be read in the browser's zone), a bare date, junk and nothing", () => {
    for (const v of ["2026-06-10T09:00:00", "2026-06-10", "tomorrow", "", null, "2026-13-45T09:00:00Z"]) expect(anchorFromAtParam(v as string | null), String(v)).toBeNull();
  });
});
