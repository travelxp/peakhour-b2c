// Every CSV the Console builds (2026-12-31 audit): text that a spreadsheet would
// run as a formula is neutralised; numbers and CSV quoting are unchanged.
import { describe, expect, it } from "vitest";
import { productsCsv } from "./commerce-console";
import { resultsCsv } from "./content-results";
import { csvCell } from "./csv-cell";
import { campaignsCsv, type CampaignRow } from "./growth-console";

const HOSTILE = ['=HYPERLINK("http://x")', "+1", "-1 text", "@x"];
/** The hostile title as its quoted or bare cell must appear. */
const safe = (t: string) => `'${t}`.replace(/"/g, '""');

const post = (title: string, views: number | null = 10) =>
  ({ title, channel: "Instagram", publishedAt: "2026-12-01T00:00:00Z", views, engagements: 2 }) as unknown as Parameters<typeof resultsCsv>[1][number];
const product = (title: string) =>
  ({ title, health: { qualityScore: 0.9, issues: [title] }, priceMinor: 100, currency: "INR", status: "active" }) as unknown as Parameters<typeof productsCsv>[0][number];
const campaign = (name: string, over: object = {}) =>
  ({ name, platform: "meta", status: "active", goal: null, ...over }) as unknown as CampaignRow;

describe.each(HOSTILE)("%s", (title) => {
  it("in the content results download", () => {
    const line = resultsCsv([], [post(title)]).split("\n")[3]!;
    expect(line.startsWith(safe(title)) || line.startsWith(`"${safe(title)}"`)).toBe(true);
  });
  it("in the products download, title and issues", () => {
    const line = productsCsv([product(title)], () => "1").split("\n")[1]!;
    expect(line.split(`"${safe(title)}"`)).toHaveLength(3);
  });
  it("in the campaigns download", () => {
    const line = campaignsCsv([campaign(title)], "INR").split("\n")[1]!;
    expect(line.startsWith(safe(title)) || line.startsWith(`"${safe(title)}"`)).toBe(true);
  });
});

describe("numbers and quoting", () => {
  it("a negative number stays a number", () => {
    expect(csvCell(-5)).toBe("-5");
    expect(resultsCsv([{ channel: "X", followers: -5, views: null, engagements: 0 }], []).split("\n")[1]).toBe("X,-5,,0");
    const line = campaignsCsv([campaign("A", { sales: { value: -5 } })], "INR").split("\n")[1]!;
    expect(line.split(",")[7]).toBe("-5");
  });
  it("commas, quotes and newlines still round-trip", () => {
    expect(csvCell('a, "b"')).toBe('"a, ""b"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(campaignsCsv([campaign('Sale, "big"')], "INR").split("\n")[1]!.startsWith('"Sale, ""big""",')).toBe(true);
    expect(productsCsv([product('Pepper, "250"')], () => "1")).toContain('"Pepper, ""250"""');
  });
});
