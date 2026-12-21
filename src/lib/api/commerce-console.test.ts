import { describe, expect, it } from "vitest";
import { cartsReadOf, cartWeekPoints, agentBudgetSentence, promiseList, promisesOfRefusal, publishStance, reviewSourceName, reviewSourcesLine, refusalCode, assistantWindow, consolePaths, leadTimeWords, outcomeDelta, refusalSentence, sharePct, tileDeltaOf, weekLabel, weeksOfCurrency, windowWords } from "./commerce-console";

describe("commerce console adapter", () => {
  it("builds the window query from the window, never from a literal", () => {
    expect(consolePaths.salesWindow({ from: "2026-11-01", to: "2026-11-28" })).toBe("/v1/commerce/summary/window?from=2026-11-01&to=2026-11-28");
    expect(consolePaths.stopTest("a/b")).toBe("/v1/commerce/pricer/tests/a%2Fb/stop");
    expect(consolePaths.assistantOutcomes(7)).toBe("/v1/commerce/assistant/outcomes?window=7");
  });

  it("gives no delta when compare is off or a side was not read", () => {
    expect(tileDeltaOf(10, 5, "")).toBeUndefined();
    expect(tileDeltaOf(10, null, "vs the 28 days before")).toBeUndefined();
    expect(tileDeltaOf(null, 5, "vs the 28 days before")).toBeUndefined();
  });

  it("keeps a real zero apart from not read", () => {
    expect(tileDeltaOf(0, 5, "vs before")?.tone).toBe("bad");
    expect(tileDeltaOf(5, 5, "vs before")).toMatchObject({ value: "no change", tone: "flat" });
  });

  it("reads the assistant's 7 or 30 days only, and says when the picker is not followed", () => {
    expect(assistantWindow({ window: "7d" })).toEqual({ days: 7, follows: true });
    expect(assistantWindow({ window: "30d" })).toEqual({ days: 30, follows: true });
    expect(assistantWindow({ window: "90d" })).toEqual({ days: 30, follows: false });
    expect(assistantWindow({ window: "custom" })).toEqual({ days: 30, follows: false });
  });

  it("delta of an outcome uses its comparable figure", () => {
    expect(outcomeDelta({ value: 12, previous: 10, comparable: 12 }, "vs before")?.tone).toBe("good");
    expect(outcomeDelta({ value: 12, previous: null, comparable: null }, "vs before")).toBeUndefined();
  });

  it("shares and words", () => {
    expect(sharePct(1, 4)).toBe(25);
    expect(sharePct(0, 0)).toBeNull();
    expect(leadTimeWords(1, false)).toBe("1 day");
    expect(leadTimeWords(14, true)).toBe("14 days (default)");
    expect(windowWords({ window: "custom", days: 10, from: "2026-11-01", to: "2026-11-10" })).toBe("2026-11-01 to 2026-11-10");
    expect(windowWords({ window: "28d", days: 28, from: "a", to: "b" })).toBe("last 28 days");
    expect(weekLabel("2026-12-07")).toBe("7 Dec");
  });

  it("draws one currency and names the other, never adding them", () => {
    const weeks = [
      { weekStart: "2026-11-30", currency: "INR", carts: 2, minor: 500 },
      { weekStart: "2026-11-30", currency: "USD", carts: 1, minor: 100 },
      { weekStart: "2026-12-07", currency: "INR", carts: 1, minor: 300 },
    ];
    const r = weeksOfCurrency(weeks);
    expect(r.currency).toBe("INR");
    expect(r.rows).toHaveLength(2);
    expect(r.others).toEqual(["USD"]);
    expect(weeksOfCurrency([]).currency).toBeNull();
  });

  it("shows the api's own sentence for a refusal, else the fallback", () => {
    expect(refusalSentence(new Error("Not on this store."), "x")).toBe("Not on this store.");
    expect(refusalSentence(null, "fallback")).toBe("fallback");
    expect(refusalSentence({ message: "  " }, "fallback")).toBe("fallback");
  });
});

describe("agent budget refusal (C1)", () => {
  it("reads the api's sentence off a 402 AGENT_BUDGET_REACHED, and nothing else", () => {
    const err = Object.assign(new Error("The pricing agent has used its 500 Peaks for the month. Nothing was charged."), { code: "AGENT_BUDGET_REACHED", status: 402 });
    expect(agentBudgetSentence(err)).toBe("The pricing agent has used its 500 Peaks for the month. Nothing was charged.");
    expect(agentBudgetSentence(Object.assign(new Error("x"), { code: "SERVER_ERROR" }))).toBeNull();
    expect(agentBudgetSentence(null)).toBeNull();
    expect(refusalCode(err)).toBe("AGENT_BUDGET_REACHED");
  });
});

describe("review publish stance (C5, C6)", () => {
  it("a viewer may not publish; an editor, admin, owner or an unknown role may (the api still refuses with a sentence)", () => {
    expect(publishStance("viewer", null).mayPublish).toBe(false);
    for (const r of ["editor", "admin", "owner", null]) expect(publishStance(r, null).mayPublish, String(r)).toBe(true);
  });
  it("REPLY_CHANNEL_UNSUPPORTED promotes copy-and-post-yourself; any other refusal does not", () => {
    expect(publishStance("editor", Object.assign(new Error("x"), { code: "REPLY_CHANNEL_UNSUPPORTED" })).cannotPost).toBe(true);
    expect(publishStance("editor", Object.assign(new Error("x"), { code: "NOT_FOUND" })).cannotPost).toBe(false);
    expect(publishStance("editor", null).cannotPost).toBe(false);
  });
});

describe("the review promise guard and source words", () => {
  it("reads the promises off a refused publish, and nothing off any other error", () => {
    const refused = Object.assign(new Error("x"), { code: "REPLY_PROMISES_UNCONFIRMED", details: { promises: ["a refund", "a replacement"] } });
    expect(promisesOfRefusal(refused)).toEqual(["a refund", "a replacement"]);
    expect(promisesOfRefusal(Object.assign(new Error("x"), { code: "REPLY_CHANNEL_UNSUPPORTED" }))).toEqual([]);
    expect(promisesOfRefusal(Object.assign(new Error("x"), { code: "REPLY_PROMISES_UNCONFIRMED", details: {} }))).toEqual([]);
    expect(promisesOfRefusal(null)).toEqual([]);
  });
  it("lists promises in plain words", () => {
    expect(promiseList(["a refund"])).toBe("a refund");
    expect(promiseList(["a refund", "a replacement"])).toBe("a refund and a replacement");
    expect(promiseList(["a refund", "a replacement", "compensation"])).toBe("a refund, a replacement and compensation");
  });
  it("names the review app or store, and shows an unknown source as it came", () => {
    expect(reviewSourceName("woocommerce")).toBe("WooCommerce");
    expect(reviewSourceName("judgeme")).toBe("Judge.me");
    expect(reviewSourceName("some_app")).toBe("Some app");
    expect(reviewSourcesLine([null, undefined, ""])).toBeNull();
    expect(reviewSourcesLine(["woocommerce", "woocommerce"])).toBe("WooCommerce");
    expect(reviewSourcesLine(["woocommerce", "judgeme"])).toBe("Judge.me and WooCommerce");
  });
});

describe("cartWeekPoints pairs each week with the week the api named, not the same position in a longer list", () => {
  it("draws the prior only where the api paired a week, filling weeks with nothing as zero", () => {
    const d = {
      weeks: [{ weekStart: "2026-12-07", currency: "INR", carts: 1, minor: 500 }],
      priorWeeks: [{ weekStart: "2026-11-23", currency: "INR", carts: 2, minor: 900 }, { weekStart: "2026-11-30", currency: "INR", carts: 9, minor: 9999 }],
      weekStarts: ["2026-11-30", "2026-12-07"],
      priorWeekStarts: ["2026-11-16", "2026-11-23", "2026-11-30"],
      priorOfWeek: ["2026-11-16", "2026-11-23"],
    };
    expect(cartWeekPoints(d, "INR", true)).toEqual([
      { date: "2026-11-30", value: 0, prior: 0 },
      { date: "2026-12-07", value: 500, prior: 900 },
    ]);
    expect(cartWeekPoints(d, "INR", false)).toEqual([{ date: "2026-11-30", value: 0 }, { date: "2026-12-07", value: 500 }]);
  });
});

describe("cartsReadOf weekStarts", () => {
  const w = (weekStart: string, minor: number) => ({ weekStart, currency: "INR", carts: 1, minor });
  it("an api without weekStarts: the weeks with sales stand in, oldest first, so the chart is not empty", () => {
    const r = cartsReadOf({ weeks: [w("2026-12-07", 200), w("2026-11-30", 100)] });
    expect(r.weekStarts).toEqual(["2026-11-30", "2026-12-07"]);
    expect(cartWeekPoints(r, "INR", false).reduce((n, p) => n + p.value, 0)).toBe(300);
  });
  it("an empty weekStarts is the same, and a real list is kept as sent", () => {
    expect(cartsReadOf({ weeks: [w("2026-11-30", 100)], weekStarts: [] }).weekStarts).toEqual(["2026-11-30"]);
    expect(cartsReadOf({ weeks: [w("2026-11-30", 100)], weekStarts: ["2026-11-23", "2026-11-30"] }).weekStarts).toEqual(["2026-11-23", "2026-11-30"]);
  });
});
