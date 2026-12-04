import { describe, expect, it } from "vitest";
import { failedJobDetail, isRunning, jobTitle, parsePillarParam, retryHome } from "./activity";

describe("activity helpers", () => {
  it("unknown pillar chips read as All", () => {
    expect(parsePillarParam("growth")).toBe("growth");
    expect(parsePillarParam("nope")).toBe("all");
    expect(parsePillarParam(null)).toBe("all");
  });
  it("names a job by its own name, else its kind", () => {
    expect(jobTitle({ displayName: "Sync", kind: "x" })).toBe("Sync");
    expect(jobTitle({ kind: "tag_drafts" })).toBe("Tagging batch");
    expect(jobTitle({ kind: "some_new_kind" })).toBe("Some New Kind");
  });
  it("running means pending or running", () => {
    expect(isRunning({ status: "pending" })).toBe(true);
    expect(isRunning({ status: "done" })).toBe(false);
  });
  it("Try again points at where the work is run, and is absent for an unknown kind", () => {
    expect(retryHome({ kind: "beehiiv_sync_full" })?.href).toBe("/dashboard/content/beehiiv");
    expect(retryHome({ kind: "x", creativeId: "abc" })?.href).toBe("/dashboard/studio");
    expect(retryHome({ kind: "mystery" })).toBeNull();
  });
  it("a failed job never claims a charge or a refund it cannot know", () => {
    const d = failedJobDetail({ kind: "mystery" });
    expect(d.charged).toMatch(/not shown here yet/);
    expect(d.retry).toBeNull();
  });
});
