// Every CSV the Console builds (2026-12-31 audit): text that a spreadsheet would
// run as a formula is neutralised; numbers and CSV quoting are unchanged.
import { describe, expect, it } from "vitest";
import { productsCsv } from "./commerce-console";
import { resultsCsv } from "./content-results";
import { csvCell } from "./csv-cell";
import { reportCsv } from "./google-reports-insights";
import { campaignsCsv, type CampaignRow } from "./growth-console";
import { workingCsv } from "./growth-working";

const HOSTILE = ['=HYPERLINK("http://x")', "+1", "-1 text", "@x"];
/** The hostile title as its quoted or bare cell must appear. */
const safe = (t: string) => `'${t}`.replace(/"/g, '""');
const quoted = (t: string) => `"${safe(t)}"`;

const post = (title: string, views: number | null = 10) =>
  ({ title, channel: "Instagram", publishedAt: "2026-12-01T00:00:00Z", views, engagements: 2 }) as unknown as Parameters<typeof resultsCsv>[1][number];
const product = (title: string) =>
  ({ title, health: { qualityScore: 0.9, issues: [title] }, priceMinor: 100, currency: "INR", status: "active" }) as unknown as Parameters<typeof productsCsv>[0][number];
const campaign = (name: string, over: object = {}) =>
  ({ name, platform: "meta", status: "active", goal: null, ...over }) as unknown as CampaignRow;

describe.each(HOSTILE)("%s", (title) => {
  it("in the content results download", () => {
    const line = resultsCsv([], [post(title)]).split("\n")[3]!;
    expect(line.startsWith(quoted(title))).toBe(true);
  });
  it("in the products download, title and issues", () => {
    const line = productsCsv([product(title)], () => "1").split("\n")[1]!;
    expect(line.split(`"${safe(title)}"`)).toHaveLength(3);
  });
  it("in the campaigns download", () => {
    const line = campaignsCsv([campaign(title)], "INR").split("\n")[1]!;
    expect(line.startsWith(quoted(title))).toBe(true);
  });
});

describe("numbers and quoting", () => {
  it("a negative number stays a number", () => {
    expect(csvCell(-5)).toBe("-5");
    expect(resultsCsv([{ channel: "X", followers: -5, views: null, engagements: 0 }], []).split("\n")[1]).toBe('"X",-5,,0');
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

/** A spreadsheet that splits on ; or tabs starts a cell inside the text, so the quote alone is not enough. */
const SPLIT: Array<[string, string]> = [
  ["Sale;=1+1", "Sale;'=1+1"],
  ["Sale\t=1+1", "Sale\t'=1+1"],
  ["Sale; \u200B@x;-2", "Sale;' \u200B@x;'-2"],
];
const searchColumns = [{ key: "term", header: "Search", cell: (r: string) => r }] as unknown as Parameters<typeof reportCsv<string>>[0];
const working = (title: string) =>
  workingCsv({
    home: { window: { from: "2026-11-01", to: "2026-12-01" }, weekly: [], kpis: [] } as unknown as Parameters<typeof workingCsv>[0]["home"],
    learning: { experiments: [{ title, status: "done" }], creativePatterns: [], heatmap: { rows: [], columns: [], cells: [] } } as unknown as Parameters<typeof workingCsv>[0]["learning"],
    unit: { one: "order", many: "orders" },
  });
const downloads: Array<[string, (title: string) => string]> = [
  ["campaigns", (t) => campaignsCsv([campaign(t)], "INR")],
  // resultsCsv folds white space in a title to one space.
  ["content results", (t) => resultsCsv([{ channel: t, followers: 1, views: 1, engagements: 1 }], [])],
  ["products", (t) => productsCsv([product(t)], () => "1")],
  ["What's working", working],
  ["Google reports", (t) => reportCsv(searchColumns, [t], "INR")],
];

describe.each(downloads)("%s: text a spreadsheet could split", (_name, build) => {
  it.each(SPLIT)("%j is one quoted cell with no formula at any start", (title, written) => {
    expect(build(title)).toContain(`"${written}"`);
  });
});

describe("a formula behind something an importer trims", () => {
  it.each([" =1+1", "\u00A0+1", "\u200B=1+1", "\u2060-1", "\uFEFF@x", "\r\n=1+1"])("%j is guarded", (text) => {
    expect(csvCell(text).startsWith(`"'`)).toBe(true);
  });
  it("plain text is only quoted", () => {
    expect(csvCell("Buy 2; get 1 - today")).toBe('"Buy 2; get 1 - today"');
    expect(csvCell("")).toBe('""');
  });
});

describe("what arrives is not always the declared type", () => {
  it("a product with a missing field or a numeric value still downloads", () => {
    const missing = { ...product("A"), status: undefined } as unknown as Parameters<typeof productsCsv>[0][number];
    expect(productsCsv([missing], () => "1").split("\n")[1]!.endsWith('"1",')).toBe(true);
    const numeric = { ...product("A"), status: 7 } as unknown as Parameters<typeof productsCsv>[0][number];
    expect(productsCsv([numeric], () => -5 as unknown as string).split("\n")[1]!.endsWith(",-5,7")).toBe(true);
  });
  it("never throws", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(true as unknown as string)).toBe('"true"');
  });
});
