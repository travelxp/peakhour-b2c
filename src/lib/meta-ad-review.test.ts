import { describe, it, expect } from "vitest";
import { reviewOf } from "./meta-ad-review";

describe("reviewOf: an Instagram and Facebook ad's state in words", () => {
  it.each([
    ["PENDING_REVIEW", "In review", false],
    ["IN_PROCESS", "In review", false],
    ["DISAPPROVED", "Not approved", false],
    ["WITH_ISSUES", "Has issues", true],
    ["ACTIVE", "Running", true],
    ["PAUSED", "Paused", false],
    ["CAMPAIGN_PAUSED", "Paused above it", false],
    ["ADSET_PAUSED", "Paused above it", false],
    ["ARCHIVED", "Removed", false],
  ])("★%s reads %s (running: %s)", (eff, label, running) => {
    const s = reviewOf({ status: "paused", effectiveStatus: eff });
    expect(s.label).toBe(label);
    expect(s.running).toBe(running);
  });
  it("★the review state wins over the status somebody set: a not-approved ad set to ACTIVE is not Running", () => {
    expect(reviewOf({ status: "active", effectiveStatus: "DISAPPROVED" })).toMatchObject({ label: "Not approved", tone: "crit", running: false });
    expect(reviewOf({ status: "active", effectiveStatus: "PENDING_REVIEW" }).running).toBe(false);
  });
  it("★a word it has no meaning for is shown as it came, never as Running", () => {
    const s = reviewOf({ status: "active", effectiveStatus: "SOMETHING_NEW" });
    expect(s.label).toBe("Something new");
    expect(s.running).toBe(false);
  });
  it("an older api with no effective status falls back to the status", () => {
    expect(reviewOf({ status: "active" })).toMatchObject({ label: "Running", running: true });
    expect(reviewOf({ status: "paused" })).toMatchObject({ label: "Paused", running: false });
  });
});
