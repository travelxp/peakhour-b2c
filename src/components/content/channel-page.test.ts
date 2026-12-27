import { describe, expect, it } from "vitest";
import { sectionOf } from "./channel-page";

const SECTIONS = [
  { key: "posts", label: "Posts" },
  { key: "scheduled", label: "Scheduled" },
] as const;

describe("which channel section a ?tab= opens", () => {
  it("a section's own key opens it", () => {
    expect(sectionOf(SECTIONS, "scheduled")).toBe("scheduled");
    expect(sectionOf(SECTIONS, "posts")).toBe("posts");
  });
  it("Overview, no tab and an unknown or retired tab (an old ?tab=boost) all show Overview, as the strip does", () => {
    for (const t of [null, "overview", "boost", ""]) expect(sectionOf(SECTIONS, t)).toBeNull();
  });
});
