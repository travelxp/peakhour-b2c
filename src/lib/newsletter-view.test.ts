import { describe, expect, it } from "vitest";
import { bucketCounts, bucketOf, cannotReadReason, countText, openRateText, percent, readTotal, shownPeaks, STAYS_USEFUL, unreadView } from "./newsletter-view";

describe("newsletter view rules", () => {
  it("an issue is grouped by how long it stays useful; no reading is Not read", () => {
    expect(bucketOf({ tags: { shelfLife: "evergreen" } })).toBe("reuse");
    expect(bucketOf({ tags: { shelfLife: "1month" } })).toBe("could");
    expect(bucketOf({ tags: { shelfLife: "1week" } })).toBe("notfit");
    expect(bucketOf({ tags: { shelfLife: "24h" } })).toBe("notfit");
    expect(bucketOf({ tags: null })).toBe("unread");
    expect(bucketOf({})).toBe("unread");
    // an unknown value is never guessed into a group
    expect(bucketOf({ tags: { shelfLife: "forever" } })).toBe("unread");
    // a Kind chosen before the issue was read leaves a placeholder tag row: still not read
    expect(bucketOf({ status: "ingested", tags: { shelfLife: "1month" } })).toBe("unread");
  });

  it("the four groups add up to All, and Good to reuse is the all-year count the Overview shows", () => {
    const rows = [{ tags: { shelfLife: "evergreen" } }, { tags: { shelfLife: "evergreen" } }, { tags: { shelfLife: "1month" } }, { tags: { shelfLife: "24h" } }, { tags: null }];
    const c = bucketCounts(rows);
    expect(c).toEqual({ all: 5, reuse: 2, could: 1, notfit: 1, unread: 1 });
    expect(c.reuse + c.could + c.notfit + c.unread).toBe(c.all);
  });

  it("plain words for how long an issue stays useful", () => {
    expect(STAYS_USEFUL.evergreen).toBe("All year");
    expect(STAYS_USEFUL["1month"]).toBe("A few weeks");
    expect(STAYS_USEFUL["1week"]).toBe("A few days");
  });

  it("the read price is the count times the rate card price; no price stays no price (never 0)", () => {
    expect(readTotal(3, 5)).toBe(15);
    expect(readTotal(2, 5)).toBe(10);
    expect(readTotal(3, null)).toBeNull();
    expect(readTotal(0, 5)).toBe(0);
    // an odd rate-card figure is rounded UP once, on the total, by the one shared helper
    expect(readTotal(3, 4)).toBe(15);
    expect(shownPeaks(12)).toBe(15);
    expect(shownPeaks(0)).toBe(0);
  });

  it("an open rate not measured is null, never 0%", () => {
    expect(openRateText(0.4813)).toBe("48%");
    expect(openRateText(0)).toBe("0%");
    expect(openRateText(null)).toBeNull();
  });

  it("numbers and shares", () => {
    expect(countText(2140)).toBe("2,140");
    expect(percent(0.9)).toBe("90%");
    expect(percent(1.4)).toBe("100%");
    expect(percent(-1)).toBe("0%");
  });

  it("says why an issue cannot be read", () => {
    expect(cannotReadReason("image_only")).toBe("Can't be read: this issue is one picture with no words in it.");
    expect(cannotReadReason("content_too_short")).toContain("not enough words");
    expect(cannotReadReason("weird", "It was too odd")).toBe("Can't be read: It was too odd");
  });
});

describe("unreadView", () => {
  it("★an ingested issue keeps only its Kind choice: no rating, tags or fit from a placeholder tag row", () => {
    const row = { status: "ingested", repurposeFit: { topBand: "green" }, tags: { contentFormat: "article", userOverriddenFormat: true, adPotentialScore: 9, sectors: [{ name: "x" }] } };
    expect(unreadView(row)).toEqual({ status: "ingested", repurposeFit: undefined, tags: { contentFormat: "article", userOverriddenFormat: true } });
  });
  it("a read issue is untouched", () => {
    const row = { status: "tagged", tags: { contentFormat: "newsletter", adPotentialScore: 9 } };
    expect(unreadView(row)).toBe(row);
  });
});
