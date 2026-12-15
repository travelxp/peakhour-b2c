import { describe, expect, it } from "vitest";
import { helpTopics } from "./help";

const text = (t: ReturnType<typeof helpTopics>) => t.map((x) => `${x.title} ${x.body}`).join("\n");

describe("helpTopics", () => {
  it("promises no trial and no Peaks number when the catalog gave none", () => {
    const t = text(helpTopics({ trialSentence: null, peaksIncluded: null }));
    expect(t).not.toMatch(/free trial|\d-day|\d{2},\d{3}/i);
  });
  it("carries the catalog's sentences when given", () => {
    const t = text(helpTopics({ trialSentence: "Trial X.", peaksIncluded: "12,345 Peaks" }));
    expect(t).toContain("Trial X.");
    expect(t).toContain("12,345 Peaks");
  });
  it("never says AI credits and keeps Presence labelled beta", () => {
    const t = text(helpTopics({ trialSentence: null, peaksIncluded: null }));
    expect(t).not.toMatch(/ai credits/i);
    expect(t).toContain("Presence is in beta");
  });
});
