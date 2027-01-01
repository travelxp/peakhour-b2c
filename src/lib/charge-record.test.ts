import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CHARGES_CSV_PATH, chargeAmount, chargeAmountSpoken, shopperChargesCopy, shopperReplyPeaks } from "@/lib/charge-record";

describe("chargeAmount", () => {
  it("a figure the api did not send as a number prints nothing rather than breaking the page", () => {
    expect(chargeAmount(null as unknown as number)).toBe("");
    expect(chargeAmount(Number.NaN)).toBe("");
  });
});

describe("the signs", () => {
  it("signs Peaks going out with a minus and Peaks coming in with a plus, and zero with neither", () => {
    expect(chargeAmount(25)).toBe("-25");
    expect(chargeAmount(1500)).toBe("-1,500");
    expect(chargeAmount(-25)).toBe("+25");
    expect(chargeAmount(-1500)).toBe("+1,500");
    expect(chargeAmount(0)).toBe("0");
    expect(chargeAmount(-0)).toBe("0");
  });

  it("says the direction in words for a screen reader", () => {
    expect(chargeAmountSpoken(25)).toBe("25 Peaks out");
    expect(chargeAmountSpoken(-1500)).toBe("1,500 Peaks in");
    expect(chargeAmountSpoken(0)).toBe("0 Peaks");
    expect(chargeAmountSpoken(Number.NaN)).toBe("");
  });
});

describe("charges from shoppers", () => {
  it("states the per-reply number from the rate card", () => {
    const peaks = shopperReplyPeaks([{ useCase: "commerce.assistant", creditMultiplier: 5, free: false }]);
    expect(peaks).toBe(5);
    const c = shopperChargesCopy(peaks);
    expect(c.body).toContain("each reply it sends uses 5 Peaks");
    expect(c.body).toContain("not when you press a button");
    expect(c.control).toContain("The assistant stops answering by itself when your Peaks run out, or when shopper chats reach the limit you set on this page.");
    expect(c.control).toContain("To stop them sooner, turn the storefront assistant off");
  });
  it("states no number the card does not carry", () => {
    expect(shopperReplyPeaks(undefined)).toBeNull();
    expect(shopperReplyPeaks([])).toBeNull();
    expect(shopperReplyPeaks([{ useCase: "commerce.assistant", creditMultiplier: 0, free: true }])).toBeNull();
    expect(shopperChargesCopy(null).body).not.toMatch(/\d/);
  });
  it("says Peaks and never AI credits on peakhour.ai", () => {
    const c = shopperChargesCopy(5);
    expect(`${c.heading} ${c.body} ${c.control}`).not.toMatch(/AI credit/);
  });
});

describe("the page", () => {
  it("links the record from Overview, and reads and downloads from the dashboard routes", () => {
    const here = (p: string) => readFileSync(resolve(import.meta.dirname, "..", p), "utf8");
    expect(CHARGES_CSV_PATH).toBe("/v1/dashboard/credits/charges.csv");
    expect(here("app/(site)/dashboard/peaks/page.tsx")).toContain("<RecordLinksCard />");
    expect(here("components/peaks/record-links-card.tsx")).toContain('"/dashboard/peaks/charges"');
    expect(here("hooks/use-peaks-record.ts")).toContain("`${KEY}/charges`");
  });
});
