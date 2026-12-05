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
  it("an older api that gives no charge never has one claimed for it", () => {
    const d = failedJobDetail({ kind: "mystery" });
    expect(d.charged).toMatch(/not shown here yet/);
    expect(d.retry).toBeNull();
    expect(d.retryNow).toBe(false);
  });
  it("a failed job shows the api's reason and charge, and a real retry when the api can run it again", () => {
    const d = failedJobDetail({ kind: "content_analyse", failureReason: "It took too long and was stopped.", chargedPeaks: 0, retryable: true });
    expect(d.what).toBe("It took too long and was stopped.");
    expect(d.charged).toBe("You were not charged.");
    expect(d.retryNow).toBe(true);
    expect(d.retry).toBeNull();
  });
  it("a charge is stated in Peaks; a job the api cannot run again falls back to where it is started", () => {
    const d = failedJobDetail({ kind: "beehiiv_sync_full", chargedPeaks: 1500, retryable: false });
    expect(d.charged).toBe("You were charged 1,500 Peaks.");
    expect(d.retryNow).toBe(false);
    expect(d.retry?.href).toBe("/dashboard/content/beehiiv");
  });
});
