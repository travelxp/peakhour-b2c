import { describe, expect, it } from "vitest";
import { dailyBudgetText } from "./growth-console";

describe("dailyBudgetText", () => {
  it("shows a daily budget in its own currency", () => {
    expect(dailyBudgetText({ value: 5, currency: "USD" })).toContain("5");
  });
  it("★is undefined (a dash) when the figure is absent or its currency is unknown: never the plan's currency", () => {
    expect(dailyBudgetText({ absent: "currency_not_recorded" })).toBeUndefined();
    expect(dailyBudgetText({ value: 5, currency: "" })).toBeUndefined();
    expect(dailyBudgetText(undefined)).toBeUndefined();
  });
});
