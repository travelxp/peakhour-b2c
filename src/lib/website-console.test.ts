import { describe, expect, it } from "vitest";
import { actionsSummary, chooseGscSiteBody, clickRatePct, compareValue, countedIn, ordersTile, SEARCH_WINDOWS, searchFigures, searchWindow, snapApiWindow, TRAFFIC_WINDOWS, sourceLabel, syncedWords, webPageAddress, WEB_PAGES_BANNER, WEB_PAGES_HOST } from "@/lib/website-console";

describe("choosing a Search Console site", () => {
  it("with nothing chosen, the site becomes the one default property", () => {
    expect(chooseGscSiteBody([], "sc-domain:a.example", ["sc-domain:a.example"])).toEqual({ properties: [{ siteUrl: "sc-domain:a.example", isDefault: true }] });
  });
  it("keeps every property already chosen (and its channel) as non-default, and never lists the chosen site twice", () => {
    const body = chooseGscSiteBody([{ siteUrl: "https://b.example/", channel: "blog" }, { siteUrl: "sc-domain:a.example" }, { siteUrl: "" }], "sc-domain:a.example", ["sc-domain:a.example", "https://b.example/"]);
    expect(body).toEqual({ properties: [{ siteUrl: "sc-domain:a.example", isDefault: true }, { siteUrl: "https://b.example/", channel: "blog", isDefault: false }] });
  });
  it("drops a kept property that is no longer verified (the api would refuse the whole body for it)", () => {
    const body = chooseGscSiteBody([{ siteUrl: "https://gone.example/" }], "sc-domain:a.example", ["sc-domain:a.example"]);
    expect(body).toEqual({ properties: [{ siteUrl: "sc-domain:a.example", isDefault: true }] });
  });
});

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


describe("snapApiWindow", () => {
  it("asks for the smallest offered window that covers the picker, capped at the biggest", () => {
    expect(snapApiWindow(7, TRAFFIC_WINDOWS)).toBe(7);
    expect(snapApiWindow(28, TRAFFIC_WINDOWS)).toBe(28);
    expect(snapApiWindow(29, TRAFFIC_WINDOWS)).toBe(30);
    expect(snapApiWindow(45, TRAFFIC_WINDOWS)).toBe(90);
    expect(snapApiWindow(400, SEARCH_WINDOWS)).toBe(90);
    expect(snapApiWindow(8, SEARCH_WINDOWS)).toBe(14);
    expect(snapApiWindow(56, SEARCH_WINDOWS)).toBe(56);
  });
});

describe("ordersTile", () => {
  it("a failed read is an honest reason, not a number", () => {
    expect(ordersTile(null).na).toMatch(/could not be loaded/);
  });
  it("no orders and no verdicts are never shown as a matched 0", () => {
    expect(ordersTile({ state: "none", orders: 0, matched: null, reason: "no_orders" }).na).toBe("No orders in this window");
    const t = ordersTile({ state: "none", orders: 12, matched: null, reason: "no_verdicts" });
    expect(t.value).toBe(12);
    expect(t.source).toMatch(/none has been matched/);
  });
  it("ready says how many were matched out of how many were checked", () => {
    const t = ordersTile({ state: "ready", orders: 20, decided: 17, matched: 10, byChannel: [] });
    expect(t).toEqual({ value: 20, source: "10 of 17 checked orders matched to a visit that came from an ad (by its click id)" });
  });
});

describe("compareValue", () => {
  it("is null unless the api had an earlier window", () => {
    expect(compareValue(undefined, "sessions")).toBeNull();
    expect(compareValue({ available: false }, "sessions")).toBeNull();
    expect(compareValue({ available: true, funnel: { sessions: 5 } }, "sessions")).toBe(5);
    expect(compareValue({ available: true, funnel: { sessions: 5 } }, "conversions")).toBeNull();
  });
});

const day = (date: string, clicks: number, impressions: number, position: number) => ({ date, clicks, impressions, ctr: clicks / Math.max(impressions, 1), position });

describe("searchFigures", () => {
  it("sums clicks and times shown, and weights the position by times shown", () => {
    const f = searchFigures([day("2026-11-01", 10, 100, 4), day("2026-11-02", 30, 300, 8)]);
    expect(f).toEqual({ clicks: 40, impressions: 400, ratePct: 10, position: 7 });
  });
  it("nothing shown is a null rate and position, never 0", () => {
    expect(searchFigures([day("2026-11-01", 0, 0, 0)])).toEqual({ clicks: 0, impressions: 0, ratePct: null, position: null });
  });
});

describe("searchWindow", () => {
  const series = Array.from({ length: 6 }, (_, i) => day(`2026-11-0${i + 1}`, i + 1, 10 * (i + 1), 5));
  it("takes the last n days and, when asked, the n before them", () => {
    const w = searchWindow(series, 3, true);
    expect(w.current?.clicks).toBe(4 + 5 + 6);
    expect(w.prior?.clicks).toBe(1 + 2 + 3);
    expect(w.covered).toBe(3);
  });
  it("no comparison when compare is off, when there are fewer than 2n days, or when a day is missing", () => {
    expect(searchWindow(series, 3, false).prior).toBeNull();
    expect(searchWindow(series, 4, true).prior).toBeNull();
    const holed = series.filter((d) => d.date !== "2026-11-03");
    expect(searchWindow(series, 2, true).prior).not.toBeNull();
    expect(searchWindow(holed, 2, true).prior).toBeNull();
    expect(searchWindow(holed, 3, true).prior).toBeNull();
  });
  it("an empty series has no figures", () => {
    expect(searchWindow(undefined, 7, true)).toMatchObject({ current: null, prior: null, covered: 0 });
  });
});

describe("Web pages tabs and expected gain", () => {
  it("an unknown or missing tab opens Needs you; a known one is kept", async () => {
    const m = await import("@/lib/website-console");
    expect(m.parseWebPagesTab(null)).toBe("needs-you");
    expect(m.parseWebPagesTab("junk")).toBe("needs-you");
    expect(m.parseWebPagesTab("sent-back")).toBe("sent-back");
    expect(m.parseWebPagesCheck("passed")).toBe("passed");
    expect(m.parseWebPagesCheck("x")).toBe("");
  });
  it("a row's state comes from the api on All and from the tab otherwise", async () => {
    const m = await import("@/lib/website-console");
    expect(m.webPageRowState({ state: "published" }, "all")).toBe("published");
    expect(m.webPageRowState({}, "sent-back")).toBe("sent-back");
    expect(m.webPageRowState({}, "all")).toBeNull();
  });
  it("expected gain: a number only when the api sends one; null or 0 says not enough data", async () => {
    const m = await import("@/lib/website-console");
    const fmt = (n: number) => String(n);
    expect(m.expectedGainLine(200, fmt)).toBe("about +200 clicks a month");
    expect(m.expectedGainLine(null, fmt)).toBe("Expected gain: not enough data yet");
    expect(m.expectedGainLine(undefined, fmt)).toBe("Expected gain: not enough data yet");
    expect(m.expectedGainLine(0, fmt)).toBe("Expected gain: not enough data yet");
  });
});

describe("Web pages search text", () => {
  it("is cut to 100 characters and trimmed; under 2 characters it is no search", async () => {
    const m = await import("@/lib/website-console");
    expect(m.clampSearch("x".repeat(150))).toHaveLength(100);
    expect(m.effectiveSearch("  ab ")).toBe("ab");
    expect(m.effectiveSearch("a")).toBe("");
    expect(m.effectiveSearch("  a ")).toBe("");
    expect(m.effectiveSearch("")).toBe("");
  });
});

describe("Web pages read-only line, send back message and paging", () => {
  const fmt = (n: number) => String(n);
  it("a published page: not counted yet, one visit, many visits", async () => {
    const m = await import("@/lib/website-console");
    expect(m.webPageDetailLine("published", { visits: null }, fmt)).toBe("Visits are not counted yet.");
    expect(m.webPageDetailLine("published", {}, fmt)).toBe("Visits are not counted yet.");
    expect(m.webPageDetailLine("published", { visits: 1 }, fmt)).toBe("1 visit");
    expect(m.webPageDetailLine("published", { visits: 12 }, fmt)).toBe("12 visits");
    expect(m.webPageDetailLine("published", { visits: 0 }, fmt)).toBe("0 visits");
  });
  it("a sent-back page shows the reason only when one was given; an unknown state shows nothing", async () => {
    const m = await import("@/lib/website-console");
    expect(m.webPageDetailLine("sent-back", { sourceMetadata: { rejectedReason: " Wrong tone " } }, fmt)).toBe("Why: Wrong tone");
    expect(m.webPageDetailLine("sent-back", {}, fmt)).toBe("");
    expect(m.webPageDetailLine("sent-back", { sourceMetadata: { rejectedReason: "  " } }, fmt)).toBe("");
    expect(m.webPageDetailLine(null, { visits: 3 }, fmt)).toBe("");
  });
  it("the Send back message promises the free rewrite only when it was queued", async () => {
    const m = await import("@/lib/website-console");
    expect(m.sendBackMessage("queued")).toContain("rewriting it for free");
    expect(m.sendBackMessage("limit_reached")).not.toContain("is rewriting");
    expect(m.sendBackMessage("no_note")).toContain("Add a note");
    expect(m.sendBackMessage(undefined)).toBe("Sent back. This page won't be published.");
  });
  it("a sent-back page says where the free rewrite stands, and a failure always says why", async () => {
    const m = await import("@/lib/website-console");
    expect(m.freeRewriteLine({ status: "failed", reason: "A newer version is already waiting." })).toBe("We couldn't rewrite it: A newer version is already waiting.");
    expect(m.freeRewriteLine({ status: "failed" })).toContain("We couldn't rewrite it:");
    expect(m.freeRewriteLine({ status: "queued" })).toContain("rewriting it for free");
    expect(m.freeRewriteLine({ status: "done" })).toContain("Rewritten for free");
    expect(m.freeRewriteLine(undefined)).toBe("");
    expect(m.webPageDetailLine("sent-back", { sourceMetadata: { rejectedReason: "thin", freeRewrite: { status: "failed", reason: "no data" } } }, fmt)).toBe("Why: thin We couldn't rewrite it: no data");
    expect(m.sendBackMessage("error")).toContain("could not start");
  });
  it("loaded pages are flattened with each row once", async () => {
    const m = await import("@/lib/website-console");
    const rows = m.flattenPages([{ rows: [{ _id: "a" }, { _id: "b" }] }, { rows: [{ _id: "b" }, { _id: "c" }] }]);
    expect(rows.map((r) => r._id)).toEqual(["a", "b", "c"]);
    expect(m.flattenPages(undefined)).toEqual([]);
  });
});

describe("the What to do next header line", () => {
  it("counts the actions and adds up their own click estimates; no estimate is no figure, never +0", () => {
    expect(actionsSummary([{ estMonthlyClicks: 400 }, { estMonthlyClicks: 240 }, { estMonthlyClicks: 0 }])).toBe("3 to do · about +640 clicks a month in all");
    expect(actionsSummary([{ estMonthlyClicks: 0 }])).toBe("1 to do");
    expect(actionsSummary([])).toBeNull();
    // the api cut the list (more sit behind the subscription): "Top N" and "in these", never "in all"
    expect(actionsSummary([{ estMonthlyClicks: 400 }, { estMonthlyClicks: 240 }], String, 5)).toBe("Top 2 to do · about +640 clicks a month in these");
  });
});
