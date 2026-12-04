import { describe, it, expect } from "vitest";
import { askPageLabel } from "./ask-page";

describe("askPageLabel", () => {
  it("names the page by its nav label", () => {
    expect(askPageLabel("/dashboard/overview")).toBe("Home");
    expect(askPageLabel("/dashboard/content/needs-ok")).toBe("Needs your OK");
  });

  it("falls back to the nearest parent for a detail page", () => {
    expect(askPageLabel("/dashboard/studio/c/6650ab6650ab6650ab6650ab")).toBeTruthy();
  });

  it("is null when the page has no nav label", () => {
    expect(askPageLabel("/dashboard/nowhere-at-all/deeper")).toBeNull();
    expect(askPageLabel(null)).toBeNull();
  });
});
