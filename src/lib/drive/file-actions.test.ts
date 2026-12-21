import { describe, expect, it } from "vitest";
import { canUseInPost, makeVariationsHref, useInPostBlocked, useInPostHref, variationsCeiling } from "./file-actions";

describe("the file panel's doors out of Drive", () => {
  it("Make variations is for pictures only and carries the file as the reference", () => {
    expect(makeVariationsHref({ id: "a b", name: "Hamper & tin", kind: "image" })).toBe("/dashboard/studio?start=scratch&reference=a+b&referenceName=Hamper+%26+tin");
    expect(makeVariationsHref({ id: "v", name: "Reel", kind: "video" })).toBeNull();
    expect(makeVariationsHref({ id: "d", name: "Menu", kind: "document" })).toBeNull();
  });

  it("the most it can cost is 4 previews rounded UP to the next 5, and unknown stays unknown", () => {
    expect(variationsCeiling(60)).toBe(240);
    expect(variationsCeiling(58)).toBe(235);
    expect(variationsCeiling(undefined)).toBeUndefined();
    expect(variationsCeiling(0)).toBeUndefined();
  });

  it("a post takes a picture or video with a public link only", () => {
    expect(canUseInPost({ kind: "document" })).toBe(false);
    expect(useInPostBlocked({ kind: "image", visibility: "private", publicUrl: undefined })).toBe(true);
    expect(useInPostBlocked({ kind: "image", visibility: "published", publicUrl: "https://m/a.png" })).toBe(false);
    expect(useInPostHref({ name: "A", publicUrl: undefined })).toBeNull();
    expect(useInPostHref({ name: "A b", publicUrl: "https://m/a.png" })).toBe("/dashboard/content/create?photo=https%3A%2F%2Fm%2Fa.png&label=A+b");
  });
});
