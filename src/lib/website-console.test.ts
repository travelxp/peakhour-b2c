import { describe, expect, it } from "vitest";
import { clickRatePct, countedIn, sourceLabel, syncedWords, webPageAddress, WEB_PAGES_BANNER, WEB_PAGES_HOST } from "@/lib/website-console";

describe("web page addresses", () => {
  it("publishes on pages.peakhour.ai, never on the merchant's own site", () => {
    expect(webPageAddress("christmas-hamper")).toBe("pages.peakhour.ai/christmas-hamper");
    expect(webPageAddress("/lead-slash")).toBe(`${WEB_PAGES_HOST}/lead-slash`);
    expect(WEB_PAGES_BANNER).toContain("pages.peakhour.ai/<slug>");
    expect(WEB_PAGES_BANNER).not.toMatch(/on your website\b(?! yet)/i);
  });
});

describe("who owns the orders from a source", () => {
  it("sends each source to the one page that counts it", () => {
    expect(countedIn("Organic Search")).toEqual({ label: "Google search", href: "/dashboard/website/search" });
    expect(countedIn("Paid Search").label).toBe("Growth");
    expect(countedIn("Organic Social").href).toBe("/dashboard/content/results");
    expect(countedIn("Direct")).toEqual({ label: "Store", href: null });
    expect(countedIn("Something new")).toEqual({ label: "Store", href: null });
  });
  it("names sources in the merchant's words", () => {
    expect(sourceLabel("Direct")).toBe("Typed your address");
    expect(sourceLabel("Referral")).toBe("Other websites");
    expect(sourceLabel("Audio")).toBe("Audio");
  });
});

describe("click rate", () => {
  it("is clicks over times shown, and has no value when nothing was shown", () => {
    expect(clickRatePct(30, 1000)).toBeCloseTo(3);
    expect(clickRatePct(0, 0)).toBeNull();
    expect(clickRatePct(5, Number.NaN)).toBeNull();
  });
});

describe("synced words", () => {
  it("says nothing when never synced", () => {
    expect(syncedWords(undefined, (s) => s)).toBe("");
    expect(syncedWords("garbage", (s) => s)).toBe("");
    expect(syncedWords("2026-12-01T06:10:00Z", () => "today")).toBe("synced today");
  });
});
