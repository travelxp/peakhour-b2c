import { describe, expect, it } from "vitest";
import { withQuery } from "@/lib/redirect-with-query";

describe("withQuery", () => {
  it("keeps the incoming query and adds extras", () => {
    expect(withQuery("/dashboard/website/traffic", { integration: "connected", tag: ["a", "b"] })).toBe("/dashboard/website/traffic?integration=connected&tag=a&tag=b");
    expect(withQuery("/dashboard/website/pages", {}, { item: "p1" })).toBe("/dashboard/website/pages?item=p1");
  });
  it("has no question mark with nothing to carry", () => {
    expect(withQuery("/x", {})).toBe("/x");
  });
});
