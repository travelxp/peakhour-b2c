import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { countryDefaultZone, resolveBusinessZone } from "./business-zone";

describe("the one zone for 'when'", () => {
  it("takes the business's zone first, then the country's default, then the browser's", () => {
    expect(resolveBusinessZone("Europe/London", "IN", "America/Chicago")).toBe("Europe/London");
    expect(resolveBusinessZone(null, "in", "America/Chicago")).toBe("Asia/Kolkata");
    expect(resolveBusinessZone("", "DE", "America/Chicago")).toBe("America/Chicago");
    expect(resolveBusinessZone(undefined, null, null)).toBeNull();
  });
  it("for a country with several zones the browser's zone beats the country default while the business has none", () => {
    expect(resolveBusinessZone(null, "US", "America/Los_Angeles")).toBe("America/Los_Angeles");
    expect(resolveBusinessZone(null, "CA", "America/Vancouver")).toBe("America/Vancouver");
    expect(resolveBusinessZone(null, "US", null)).toBe("America/New_York");
    expect(resolveBusinessZone("America/Chicago", "US", "America/Los_Angeles")).toBe("America/Chicago");
    expect(resolveBusinessZone(null, "IN", "America/Chicago")).toBe("Asia/Kolkata");
  });
  it("a name the engine cannot read is not a zone", () => {
    expect(resolveBusinessZone("Mars/Olympus", "GB", null)).toBe("Europe/London");
    expect(countryDefaultZone("ZZ")).toBeNull();
  });
  it("no screen reads a personal time zone any more", () => {
    for (const file of ["src/components/commerce/orders-window-picker.tsx", "src/components/inbox/team-desk-card.tsx", "src/app/(site)/dashboard/settings/whatsapp/page.tsx"]) {
      const source = readFileSync(resolve(process.cwd(), file), "utf8");
      expect(source, file).not.toMatch(/preferences\??\.timezone/);
    }
  });
});
