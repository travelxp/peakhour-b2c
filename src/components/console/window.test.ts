import { describe, expect, it } from "vitest";
import { resolveWindow, windowParams } from "./window";

const NOW = new Date("2026-12-05T10:00:00Z");
const p = (q: string) => new URLSearchParams(q);

describe("resolveWindow", () => {
  it("defaults to 28 days against the prior 28", () => {
    const w = resolveWindow(p(""), NOW);
    expect(w).toMatchObject({ window: "28d", compare: true, from: "2026-11-08", to: "2026-12-05", prevFrom: "2026-10-11", prevTo: "2026-11-07", days: 28 });
    expect(w.label).toBe("Last 28 days compared with the 28 before");
    expect(w.compareLabel).toBe("vs prior 28 days");
  });
  it("reads 7d and 90d", () => {
    expect(resolveWindow(p("window=7d"), NOW)).toMatchObject({ from: "2026-11-29", days: 7, prevTo: "2026-11-28" });
    expect(resolveWindow(p("window=90d"), NOW).days).toBe(90);
  });
  it("compare=off drops the prior range and the words", () => {
    const w = resolveWindow(p("compare=off"), NOW);
    expect(w.prevFrom).toBeNull();
    expect(w.prevTo).toBeNull();
    expect(w.label).toBe("Last 28 days");
    expect(w.compareLabel).toBe("");
  });
  it("custom uses from/to, prior is the same length just before", () => {
    const w = resolveWindow(p("window=custom&from=2026-11-01&to=2026-11-10"), NOW);
    expect(w).toMatchObject({ window: "custom", days: 10, prevFrom: "2026-10-22", prevTo: "2026-10-31" });
  });
  it("falls back to the default for junk or reversed input", () => {
    expect(resolveWindow(p("window=banana"), NOW).window).toBe("28d");
    expect(resolveWindow(p("window=custom"), NOW).window).toBe("28d");
    expect(resolveWindow(p("window=custom&from=2026-11-10&to=2026-11-01"), NOW).window).toBe("28d");
  });
});

describe("windowParams", () => {
  it("leaves defaults out of the URL and keeps other params", () => {
    expect(windowParams({ window: "28d" }, p("window=7d&tab=x")).toString()).toBe("tab=x");
    expect(windowParams({ window: "7d" }, p("tab=x")).toString()).toBe("tab=x&window=7d");
    expect(windowParams({ compare: false }, p("")).toString()).toBe("compare=off");
    expect(windowParams({ compare: true }, p("compare=off")).toString()).toBe("");
  });
  it("drops custom dates when a preset is chosen", () => {
    expect(windowParams({ window: "90d" }, p("window=custom&from=2026-11-01&to=2026-11-10")).toString()).toBe("window=90d");
  });
});
