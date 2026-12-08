import { describe, it, expect } from "vitest";
import { planJsonVerdict } from "@/lib/content-plan-response";

describe("a plain-JSON Get Ideas / Plan Week answer", () => {
  it("Plan Week: the saved days complete the run (a day that failed to save has no _id and is not counted)", () => {
    const v = planJsonVerdict({ data: { plan: [{ _id: "a", topic: "Monday sale" }, { _id: null, topic: "Lost" }, { _id: "c", topic: "Friday recap" }], rawText: "" } }, true);
    expect(v).toEqual({ kind: "complete", count: 2, ideas: [{ topic: "Monday sale" }, { topic: "Friday recap" }] });
  });
  it("Plan Week: an empty plan says so (it was not charged) instead of saying nothing", () => {
    expect(planJsonVerdict({ data: { plan: null } }, true)).toMatchObject({ kind: "error", message: expect.stringContaining("nothing was charged") });
  });
  it("Get Ideas: suggestions complete the run", () => {
    expect(planJsonVerdict({ data: { suggestions: [{ topic: "A" }] } }, true)).toEqual({ kind: "complete", count: 1, ideas: [{ topic: "A" }] });
  });
  it("an error body is shown, and a failed response with no body is still an error", () => {
    expect(planJsonVerdict({ error: { message: "Out of Peaks" } }, false)).toEqual({ kind: "error", message: "Out of Peaks" });
    expect(planJsonVerdict(null, false)).toMatchObject({ kind: "error" });
    expect(planJsonVerdict(null, true)).toEqual({ kind: "none" });
  });
});
