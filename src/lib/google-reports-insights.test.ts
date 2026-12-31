import { describe, expect, it } from "vitest";
import type { GoogleKeywordReportRow } from "@/lib/api/google-ads";
import { GOOGLE_REPORT_COLUMNS, GOOGLE_REPORT_DEFAULT_TAB, GOOGLE_REPORT_TABS } from "@/lib/google-reports-view";
import { csvCell, keywordStandouts, reportCsv } from "@/lib/google-reports-insights";

const kw = (text: string, costRupees: number, conversions: number): GoogleKeywordReportRow => ({ text, clicks: 10, impressions: 100, costMicros: costRupees * 1_000_000, conversions });

// the design's own example: five keywords, 24 results, two of them wasted
const ROWS = [kw("buy cardamom online", 2900, 11), kw("malabar cardamom 200g", 2180, 8), kw("kerala spices online", 2060, 5), kw("spices", 980, 0), kw("elaichi price", 480, 0)];

describe("what stands out", () => {
  it("names the keywords that cost and brought nothing, with their share of the spend shown", () => {
    const [waste] = keywordStandouts(ROWS, "INR");
    expect(waste!.key).toBe("waste");
    expect(waste!.title).toMatch(/1,460/);
    expect(waste!.title).toMatch(/2 keywords that brought no results/);
    expect(waste!.detail).toContain("“spices” and “elaichi price”");
    expect(waste!.detail).toContain("17%");
  });
  it("names the keyword that brought most results, and the cost of each", () => {
    const leader = keywordStandouts(ROWS, "INR")[1]!;
    expect(leader.title).toContain("“buy cardamom online” brought 11 of 24 results");
    expect(leader.detail).toMatch(/263\.64/);
    expect(leader.detail).toContain("the cheapest keyword you have");
  });
  it("does not call the leader cheapest when another keyword costs less per result", () => {
    const rows = [kw("a", 1000, 5), kw("b", 400, 4), kw("c", 100, 0)];
    const leader = keywordStandouts(rows, "INR").find((s) => s.key === "leader")!;
    expect(leader.title).toContain("“a”");
    expect(leader.detail).not.toContain("cheapest");
  });
  it("says nothing when nothing stands out, or there is too little to compare", () => {
    expect(keywordStandouts([], "INR")).toEqual([]);
    expect(keywordStandouts([kw("a", 100, 1)], "INR")).toEqual([]);
    // an account with no results at all is not a story about two keywords
    expect(keywordStandouts([kw("a", 100, 0), kw("b", 100, 0)], "INR")).toEqual([]);
    // one stray click is not news
    expect(keywordStandouts([kw("a", 1000, 5), kw("b", 1000, 5), kw("c", 10, 0)], "INR").some((s) => s.key === "waste")).toBe(false);
  });
});

describe("download this table", () => {
  it("the file has the page's headings and the page's words", () => {
    const csv = reportCsv(GOOGLE_REPORT_COLUMNS.keywords as never, ROWS as never, "INR");
    const [head, first] = csv.split("\r\n");
    expect(head).toContain("Times shown");
    expect(head).toContain("Bid to reach page 1");
    expect(first).toContain("buy cardamom online");
    expect(csv.split("\r\n").filter(Boolean)).toHaveLength(ROWS.length + 1);
  });
  it("quotes commas and quotes, and never lets a typed search run as a formula", () => {
    expect(csvCell('a, "b"')).toBe('"a, ""b"""');
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell("-1+1")).toBe(`"'-1+1"`);
    expect(csvCell("plain")).toBe('"plain"');
  });
});

describe("the tabs", () => {
  it("open on Keywords and use the page's own names", () => {
    expect(GOOGLE_REPORT_DEFAULT_TAB).toBe("keywords");
    expect(GOOGLE_REPORT_TABS.map((t) => t.label)).toEqual(["Whole account", "Campaigns", "Ads", "Keywords", "What people searched", "Shared bidding"]);
  });
});

describe("review: no currency symbol is hard-coded", () => {
  it("the waste icon is neutral, whatever the account's currency", () => {
    const rows = [
      { text: "gifts", costMicros: 5_000_000, conversions: 4 },
      { text: "free pens", costMicros: 5_000_000, conversions: 0 },
    ] as never;
    for (const currency of ["INR", "USD", "GBP", undefined]) {
      const waste = keywordStandouts(rows, currency).find((s) => s.key === "waste")!;
      expect(waste.icon).toBe("!");
      expect(waste.icon).not.toMatch(/[₹$£€]/);
    }
  });
});
