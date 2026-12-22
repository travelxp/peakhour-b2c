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
  it("useLocale binds the business zone", () => {
    const source = readFileSync(resolve(process.cwd(), "src/hooks/use-locale.ts"), "utf8");
    expect(source).toMatch(/useBusinessZoneState\(\)/);
    expect(source).toMatch(/withBusinessZone\(/);
    expect(source).not.toMatch(/preferences\??\.timezone/);
  });
});
