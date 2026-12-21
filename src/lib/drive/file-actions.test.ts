import { describe, expect, it } from "vitest";
import { canUseInPost, DOES_NOT_FIT, makeVariationsHref, NO_PUBLIC_LINK, useInPost, VARIATION_PREVIEWS, variationsCeiling } from "./file-actions";
import { PRIVATE_NEEDS_PUBLIC } from "./fit";
import { PREVIEW_COUNTS } from "@/lib/api/creative-studio";

describe("the file panel's doors out of Drive", () => {
  it("Make variations is for pictures only and carries the file as the reference", () => {
    expect(makeVariationsHref({ id: "a b", name: "Hamper & tin", kind: "image" })).toBe("/dashboard/studio?start=scratch&reference=a+b&referenceName=Hamper+%26+tin");
    expect(makeVariationsHref({ id: "v", name: "Reel", kind: "video" })).toBeNull();
    expect(makeVariationsHref({ id: "d", name: "Menu", kind: "document" })).toBeNull();
  });

  it("the most it can cost is the most previews Studio offers, rounded UP to the next 5, and unknown stays unknown", () => {
    expect(variationsCeiling(60)).toBe(360);
    expect(variationsCeiling(58)).toBe(350); // 6 x 58 = 348
    expect(variationsCeiling(undefined)).toBeUndefined();
    expect(variationsCeiling(0)).toBeUndefined();
  });

  const img = { name: "A b", kind: "image" as const, visibility: "published" as const, publicUrl: "https://m/a.png" };
  it("the ceiling follows Studio's largest preview count", () => {
    expect(VARIATION_PREVIEWS).toBe(Math.max(...PREVIEW_COUNTS));
    expect(VARIATION_PREVIEWS).toBeGreaterThan(4);
  });
  it("a post takes a picture only, not a video or a document", () => {
    expect(canUseInPost({ kind: "image" })).toBe(true);
    expect(canUseInPost({ kind: "video" })).toBe(false);
    expect(canUseInPost({ kind: "document" })).toBe(false);
    expect(useInPost({ ...img, kind: "video" })).toEqual({ ok: false, note: "Only a picture can start a post." });
  });
  it("a Private file says it needs a public link, and a published file with none says its own reason", () => {
    expect(useInPost({ ...img, visibility: "private", publicUrl: undefined })).toEqual({ ok: false, note: PRIVATE_NEEDS_PUBLIC });
    expect(useInPost({ ...img, publicUrl: undefined })).toEqual({ ok: false, note: NO_PUBLIC_LINK });
    expect(NO_PUBLIC_LINK).not.toBe(PRIVATE_NEEDS_PUBLIC);
  });
  it("a file not checked yet starts the post as before; one that fits starts it for that channel", () => {
    expect(useInPost(img)).toEqual({ ok: true, channel: null, href: "/dashboard/content/create?photo=https%3A%2F%2Fm%2Fa.png&label=A+b" });
    const r = useInPost({ ...img, channelFit: [{ channel: "linkedin", fit: "poor", reason: "too small" }, { channel: "instagram", fit: "good" }] });
    expect(r).toEqual({ ok: true, channel: "instagram", href: "/dashboard/content/create?photo=https%3A%2F%2Fm%2Fa.png&label=A+b&channel=instagram" });
  });
  it("a picture that needs a check says why; one no checked channel takes is refused with the api's reason", () => {
    expect(useInPost({ ...img, channelFit: [{ channel: "x", fit: "possible", reason: "Crops to square" }] })).toMatchObject({ ok: true, channel: "x", note: "Crops to square" });
    expect(useInPost({ ...img, channelFit: [{ channel: "instagram", fit: "poor", reason: "Under 320 pixels wide" }] })).toEqual({ ok: false, note: `${DOES_NOT_FIT}: Under 320 pixels wide` });
    // a verdict for a place that is not a post (an ad placement) says nothing about one
    expect(useInPost({ ...img, channelFit: [{ channel: "googlebusiness", fit: "poor" }] })).toMatchObject({ ok: true });
  });
});
