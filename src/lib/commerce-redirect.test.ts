import { describe, expect, it } from "vitest";
import { redirectTarget } from "@/lib/commerce-redirect";

describe("renamed Commerce addresses", () => {
  it("send the visitor to the new route", () => {
    expect(redirectTarget("/dashboard/commerce/products", {})).toBe("/dashboard/commerce/products");
  });
  it("keep the query they came with, dropping empty and repeated values", () => {
    expect(redirectTarget("/dashboard/commerce/products", { filter: "needs_work", x: undefined, y: ["a", "b"] })).toBe("/dashboard/commerce/products?filter=needs_work");
  });
  it("keep the tab the redirect itself chooses (Knowledge base lands on Answers)", () => {
    expect(redirectTarget("/dashboard/commerce/assistant?tab=knowledge", { tab: "questions" })).toBe("/dashboard/commerce/assistant?tab=knowledge");
    expect(redirectTarget("/dashboard/commerce/assistant?tab=knowledge", { item: "e1" })).toBe("/dashboard/commerce/assistant?tab=knowledge&item=e1");
  });
});
