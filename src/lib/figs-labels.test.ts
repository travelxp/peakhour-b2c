import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { soldSummary } from "./commerce-console";
import { activityDays } from "./activity";
import { leftToConfirmLine } from "./knowledge-base";

// FIGS: figure labels that say what they count. Each fails on the code before the change.
const read = (p: string) => readFileSync(join(process.cwd(), "src", p), "utf8");

describe("Peaks figures name their scope", () => {
  it("Activity's tile says this business; the Peaks page's tile says the whole account", () => {
    expect(read("app/(site)/dashboard/activity/_components/activity-tiles.tsx")).toContain("this business, charged after refunds");
    expect(read("components/peaks/peaks-overview.tsx")).toContain("whole account, all pillars");
  });
  it("the unused Peaks trend card and its history hook are gone", () => {
    expect(() => read("components/dashboard/peaks-trend-card.tsx")).toThrow();
    expect(read("hooks/use-credits.ts")).not.toContain("useCreditsHistory");
  });
});

describe("Stock: not-sold counts carry their context", () => {
  it("'Of 200 products, 1 sold in the last 30 days (paid orders only).'", () => {
    const items = [{ unitsSold: 3 }, ...Array.from({ length: 199 }, () => ({ unitsSold: 0 }))] as never;
    expect(soldSummary(items)).toBe("Of 200 products, 1 sold in the last 30 days (paid orders only).");
  });
});

describe("one window, one default", () => {
  it("Activity's custom-range fallback is the 30-day window", () => {
    expect(activityDays({ window: "custom", days: 12 })).toBe(30);
  });
});

describe("conversation figures are named by what they count", () => {
  it("Left to confirm says it is the assistant's list, not the Inbox's waiting count", () => {
    expect(leftToConfirmLine({ total: 3, toAnswer: 1, window: { days: 30 } })).toContain("not the Inbox");
  });
});
