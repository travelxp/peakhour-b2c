import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { countryDefaultZone, resolveBusinessZone } from "./business-zone";

describe("the one zone for 'when'", () => {
  it("takes the business's zone first, then the country's default, then NONE (never the browser's)", () => {
    expect(resolveBusinessZone("Europe/London", "IN")).toBe("Europe/London");
    expect(resolveBusinessZone(null, "in")).toBe("Asia/Kolkata");
    expect(resolveBusinessZone("", "DE")).toBeNull();
    expect(resolveBusinessZone(undefined, null)).toBeNull();
  });
  it("a business with no zone gets the country's default even for a country with several zones: the browser's zone is never used for a business", () => {
    expect(resolveBusinessZone(null, "US")).toBe("America/New_York");
    expect(resolveBusinessZone(null, "CA")).toBe("America/Toronto");
    expect(resolveBusinessZone("America/Chicago", "US")).toBe("America/Chicago");
    expect(resolveBusinessZone.length).toBe(2);
  });
  it("a name the engine cannot read is not a zone", () => {
    expect(resolveBusinessZone("Mars/Olympus", "GB")).toBe("Europe/London");
    expect(countryDefaultZone("ZZ")).toBeNull();
  });
  it("no screen reads a personal time zone any more", () => {
    for (const file of ["src/components/commerce/orders-window-picker.tsx", "src/components/inbox/team-desk-card.tsx", "src/app/(site)/dashboard/settings/whatsapp/page.tsx"]) {
      const source = readFileSync(resolve(process.cwd(), file), "utf8");
      expect(source, file).not.toMatch(/preferences\??\.timezone/);
    }
  });
  it("★the WhatsApp ledger and conversation wait on the business zone and never fall back to the browser's", () => {
    const source = readFileSync(resolve(process.cwd(), "src/app/(site)/dashboard/settings/whatsapp/page.tsx"), "utf8");
    expect(source).toMatch(/useWhenZoneState\(\)/);
    expect(source).toMatch(/\{zoneGate \?\? \(\s*<ActivityLedger/);
    expect(source).toMatch(/\{zoneGate \?\? \(\s*<ConversationThread/);
    expect(source).not.toMatch(/useWhenZone\(\)/);
    // ★NEVER UTC FOR A BUSINESS THAT HOLDS NO ZONE (owner rule): it is asked to pick one
    expect(source).not.toMatch(/"UTC"/);
    expect(source).toMatch(/zoneState\.unset \? \(\s*<PickZonePrompt \/>/);
  });
});
