import { describe, expect, it } from "vitest";
import { resolveWindow, windowParams } from "./window";

const NOW = new Date("2026-12-05T10:00:00Z");
const p = (q: string) => new URLSearchParams(q);

describe("resolveWindow", () => {
  it("defaults to 30 days against the prior 30 (FIGS: one window everywhere)", () => {
    const w = resolveWindow(p(""), NOW);
    expect(w).toMatchObject({ window: "30d", compare: true, from: "2026-11-06", to: "2026-12-05", prevFrom: "2026-10-07", prevTo: "2026-11-05", days: 30 });
    expect(w.label).toBe("Last 30 days compared with the 30 before");
    expect(w.compareLabel).toBe("vs prior 30 days");
  });
  it("reads 7d and 90d", () => {
    expect(resolveWindow(p("window=7d"), NOW)).toMatchObject({ from: "2026-11-29", days: 7, prevTo: "2026-11-28" });
    expect(resolveWindow(p("window=90d"), NOW).days).toBe(90);
  });
  it("compare=off drops the prior range and the words", () => {
    const w = resolveWindow(p("compare=off"), NOW);
    expect(w.prevFrom).toBeNull();
    expect(w.prevTo).toBeNull();
    expect(w.label).toBe("Last 30 days");
    expect(w.compareLabel).toBe("");
  });
  it("custom uses from/to, prior is the same length just before", () => {
    const w = resolveWindow(p("window=custom&from=2026-11-01&to=2026-11-10"), NOW);
    expect(w).toMatchObject({ window: "custom", days: 10, prevFrom: "2026-10-22", prevTo: "2026-10-31" });
  });
  it("falls back to the default for junk or reversed input", () => {
    expect(resolveWindow(p("window=banana"), NOW).window).toBe("30d");
    expect(resolveWindow(p("window=custom"), NOW).window).toBe("30d");
    expect(resolveWindow(p("window=custom&from=2026-11-10&to=2026-11-01"), NOW).window).toBe("30d");
  });
});

describe("windowParams", () => {
  it("leaves defaults out of the URL and keeps other params", () => {
    expect(windowParams({ window: "30d" }, p("window=7d&tab=x")).toString()).toBe("tab=x");
    expect(windowParams({ window: "7d" }, p("tab=x")).toString()).toBe("tab=x&window=7d");
    expect(windowParams({ compare: false }, p("")).toString()).toBe("compare=off");
    expect(windowParams({ compare: true }, p("compare=off")).toString()).toBe("");
  });
  it("drops custom dates when a preset is chosen", () => {
    expect(windowParams({ window: "90d" }, p("window=custom&from=2026-11-01&to=2026-11-10")).toString()).toBe("window=90d");
  });
});

import { COMMERCE_DEFAULT_WINDOW, profileForPath } from "./window";

describe("the Commerce profile (STOCK30): 30 days, compared with the 30 before", () => {
  it("is chosen by the path, so every Commerce page follows without a change of its own", () => {
    expect(profileForPath("/dashboard/commerce")).toBe("commerce");
    expect(profileForPath("/dashboard/commerce/stock")).toBe("commerce");
    expect(profileForPath("/dashboard/commerce-x")).toBe("console");
    expect(profileForPath("/dashboard/growth")).toBe("console");
    expect(profileForPath(null)).toBe("console");
  });
  it("defaults to 30 days against the prior 30, with 7d | 30d | 90d on offer", () => {
    const w = resolveWindow(p(""), NOW, "commerce");
    expect(w).toMatchObject({ window: "30d", days: 30, compare: true, presets: ["7d", "30d", "90d"] });
    expect(w.label).toBe("Last 30 days compared with the 30 before");
    expect(w.compareLabel).toBe("vs prior 30 days");
    expect(COMMERCE_DEFAULT_WINDOW).toBe("30d");
    expect(resolveWindow(p("window=28d"), NOW, "commerce").window).toBe("30d");
    expect(resolveWindow(p("window=7d"), NOW, "commerce").days).toBe(7);
  });
  it("leaves the plain URL clean for 30d on Commerce, and the console default is the same 30 elsewhere", () => {
    expect(windowParams({ window: "30d" }, p("window=7d"), "commerce").toString()).toBe("");
    expect(windowParams({ window: "30d" }, p("window=7d")).toString()).toBe("");
    expect(resolveWindow(p(""), NOW).days).toBe(30);
    // an old link with window=28d falls back to the default rather than keeping a second window
    expect(resolveWindow(p("window=28d"), NOW).window).toBe("30d");
  });
});

import { COMMERCE_WINDOW_PRESETS } from "./window";
import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";
describe("the Commerce middle preset is the constant", () => {
  it("is built from COMMERCE_WINDOW_DAYS", () => expect(COMMERCE_WINDOW_PRESETS[1]).toBe(`${COMMERCE_WINDOW_DAYS}d`));
});
