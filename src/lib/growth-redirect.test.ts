import { describe, expect, it } from "vitest";
import { withQuery } from "./growth-redirect";

describe("withQuery", () => {
  it("carries the query over", () => {
    expect(withQuery("/dashboard/growth/campaigns", { channel: "meta", adAccount: "act_1" })).toBe("/dashboard/growth/campaigns?channel=meta&adAccount=act_1");
  });
  it("keeps repeated keys and skips undefined and dropped ones", () => {
    expect(withQuery("/x", { a: ["1", "2"], b: undefined, c: "3" }, ["c"])).toBe("/x?a=1&a=2");
  });
  it("adds nothing when there is no query", () => {
    expect(withQuery("/x", {})).toBe("/x");
    expect(withQuery("/x", undefined)).toBe("/x");
  });
  it("appends to a target that already has a query", () => {
    expect(withQuery("/x?tab=a", { channel: "x" })).toBe("/x?tab=a&channel=x");
  });
});
