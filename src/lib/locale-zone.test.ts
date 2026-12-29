import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { formatDateTime, withBusinessZone } from "./locale";

describe("dates are formatted in the business's zone, never the person's old preference", () => {
  it("withBusinessZone drops preferences.timezone and uses the business zone", () => {
    expect(withBusinessZone({ timezone: "Asia/Tokyo", dateFormat: "DD/MM/YYYY" } as never, "Asia/Kolkata")).toMatchObject({ timezone: "Asia/Kolkata", dateFormat: "DD/MM/YYYY" });
    expect((withBusinessZone({ timezone: "Asia/Tokyo" } as never, null) as { timezone?: string }).timezone).toBeUndefined();
  });
  it("an instant just before midnight in Kolkata reads as that day there, whatever zone the old preference named", () => {
    const at = "2026-03-01T18:40:00Z"; // 00:10 on 2 March in Kolkata
    const kolkata = formatDateTime(at, withBusinessZone({ timezone: "Pacific/Honolulu" } as never, "Asia/Kolkata"));
    expect(kolkata).toMatch(/12:10/);
    expect(kolkata).not.toBe(formatDateTime(at, { timezone: "Pacific/Honolulu" } as never));
  });
  it("★no preference zone and no business zone: IST (the team's own), never the browser's (owner 2026-12-23)", () => {
    const at = "2026-03-01T18:40:00Z"; // 00:10 on 2 March in Kolkata
    expect(formatDateTime(at, null)).toMatch(/12:10/);
    expect(formatDateTime(at, null), "no chosen date format still says the day").toMatch(/2026/);
    expect(formatDateTime(at, { dateFormat: "DD/MM/YYYY" } as never)).toMatch(/02\/03\/2026/);
    // the machine running this may itself be on India time, so the rule is also held at the source: the formatters never ask the host for a zone
    const source = readFileSync(resolve(process.cwd(), "src/lib/locale.ts"), "utf8");
    expect(source).not.toMatch(/resolvedOptions\(\)\.timeZone/);
    expect(source).toMatch(/timezone: prefs\?\.timezone \|\| STAFF_TIME_ZONE/);
  });
  it("useLocale binds the business zone", () => {
    const source = readFileSync(resolve(process.cwd(), "src/hooks/use-locale.ts"), "utf8");
    expect(source).toMatch(/useBusinessZoneState\(\)/);
    expect(source).toMatch(/withBusinessZone\(/);
    expect(source).not.toMatch(/preferences\??\.timezone/);
  });
});
