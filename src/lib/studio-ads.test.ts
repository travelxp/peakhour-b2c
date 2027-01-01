import { describe, expect, it } from "vitest";
import { adCaption, adThing, adThingOf, adWords, laterDays } from "@/lib/studio-ads";
import type { PreviewView } from "@/lib/api/creative-studio";
import { ADS_COPY, EASY_COPY } from "@/lib/studio-easy-copy";

const ad = (stage: string, headline: string | null = "Christmas has landed") => ({ ad: { stage, headline, small: null } }) as unknown as PreviewView;
const making = { id: "v1", state: "making" as const, src: null };

describe("designed ads helpers", () => {
  it("spreads posts by days at the same clock time, over a clock change too", () => {
    // London puts its clocks forward on 29 March 2026: 10:00 stays 10:00.
    expect(laterDays(new Date("2026-03-28T10:00:00Z"), 3, "Europe/London").toISOString()).toBe("2026-03-31T09:00:00.000Z");
    expect(laterDays(new Date("2026-12-12T04:30:00Z"), 3, "Asia/Kolkata").toISOString()).toBe("2026-12-15T04:30:00.000Z");
  });

  it("captions a box from the api's stage", () => {
    expect(adCaption(making, undefined, "hamper")).toBe("Finding an idea");
    expect(adCaption(making, ad("designing"), "hamper")).toBe("Designing: “Christmas has landed”");
    expect(adCaption(making, ad("checking"), "hamper")).toBe("Checking the words and the hamper");
    expect(adCaption(making, ad("checking"), "")).toBe("Checking the words");
    expect(adCaption({ ...making, state: "ready" }, ad("done"), "hamper")).toBe("Ready");
  });

  it("names a product only while it reads inside a sentence", () => {
    expect(adThing("Christmas hamper")).toBe("Christmas hamper");
    expect(adThing("Organic Kerala Cardamom 100 g pouch, hand picked")).toBe("");
    expect(adThing(undefined)).toBe("");
  });

  it("makes a post's words from the ad's own", () => {
    expect(adWords({ headline: "Old", offer: "o", ad: { headline: "New", small: "By hand" } } as unknown as PreviewView)).toBe("New\nBy hand");
  });

  it("never titles the wait with a plan's title", () => {
    expect(EASY_COPY.makingTitle(4, "")).toBe("Making 4 options for your post");
    expect(EASY_COPY.makingTitle(4, "Gift box")).toBe("Making 4 options for your Gift box post");
    expect(ADS_COPY.makingMore(2, "")).toBe("Making 2 more ads for your post");
  });
});

describe("adThingOf: the product one ad is named by", () => {
  it("one product the ad shows is its name, whatever the set's first product is", () => {
    expect(adThingOf({ products: ["Arlo Organic Coffee Table"] }, "Arlo Artisan Console Table")).toBe("Arlo Organic Coffee Table");
  });
  it("several products are no one name, and an api that does not say keeps the set's", () => {
    expect(adThingOf({ products: ["A", "B"] }, "A")).toBe("");
    expect(adThingOf({}, "A")).toBe("A");
    expect(adThingOf({ products: [] }, "A")).toBe("A");
    expect(adThingOf(null, "A")).toBe("A");
  });
});

describe("adCaption names the ad's own product while it is checked", () => {
  it("the product the ad shows, not the set's first", () => {
    const p = { ad: { stage: "checking", headline: "H", small: null, products: ["Coffee table"] } } as unknown as PreviewView;
    expect(adCaption(making, p, "Console table")).toBe(EASY_COPY.stage.checking("Coffee table"));
    expect(adCaption(making, ad("checking"), "Console table")).toBe(EASY_COPY.stage.checking("Console table"));
  });
});
