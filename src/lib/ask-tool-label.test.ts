import { describe, expect, it } from "vitest";
import { toolChipLabel } from "@/lib/ask-tool-label";
import { askThreadsPath } from "@/hooks/use-ask-threads";

describe("toolChipLabel", () => {
  it("prefers the label the tool's own output carries", () => {
    expect(toolChipLabel("sales_summary", { label: "Reading your sales", data: {} }, { sales_summary: "Other" })).toBe("Reading your sales");
  });
  it("falls back to the api's label list while the tool is running, then to the name in words", () => {
    expect(toolChipLabel("sales_summary", undefined, { sales_summary: "Reading your sales" })).toBe("Reading your sales");
    expect(toolChipLabel("sales_summary", { data: {} }, { sales_summary: "Reading your sales" })).toBe("Reading your sales");
    expect(toolChipLabel("sales_by_product", undefined, {})).toBe("sales by product");
    expect(toolChipLabel("sales_by_product", "[earlier result omitted]", null)).toBe("sales by product");
    expect(toolChipLabel("x_y", { label: "  " }, null)).toBe("x y");
    expect(toolChipLabel("x_y", [1], null)).toBe("x y");
  });
});

describe("askThreadsPath", () => {
  it("builds the list request: business by default, every business with scope all, a trimmed title filter", () => {
    expect(askThreadsPath()).toBe("/v1/ask/threads");
    expect(askThreadsPath({ scope: "all" })).toBe("/v1/ask/threads?scope=all");
    expect(askThreadsPath({ q: "  sales & stock " })).toBe("/v1/ask/threads?q=sales+%26+stock");
    expect(askThreadsPath({ scope: "all", q: "x" })).toBe("/v1/ask/threads?scope=all&q=x");
    expect(askThreadsPath({ q: "   " })).toBe("/v1/ask/threads");
  });
});
