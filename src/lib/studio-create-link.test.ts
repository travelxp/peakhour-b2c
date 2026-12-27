import { describe, expect, it } from "vitest";
import { CREATE_TEXT_MAX, createDraftLink, readyVersions } from "./studio-publish";

const v = (id: string, channel: string, format: "feed" | "story" | "reel" | null = "feed", label = "Feed post") => ({ id, channel, label, format });
const m = (versionId: string, url: string) => ({ versionId, url });
const read = (href: string) => new URL(href, "https://x.test");

describe("createDraftLink", () => {
  it("carries the picture, its channel and that channel's caption, as Create reads them", () => {
    const r = createDraftLink([v("a", "instagram"), v("b", "linkedin")], [m("b", "https://m/b.png"), m("a", "https://m/a.png?x=1&y=2")], { instagram: " Flat 20% off & more ", linkedin: "Other" }, "your Studio picture")!;
    const u = read(r.href);
    expect(u.pathname).toBe("/dashboard/content/create");
    expect(Object.fromEntries(u.searchParams)).toEqual({ photo: "https://m/a.png?x=1&y=2", channel: "instagram", label: "your Studio picture", text: "Flat 20% off & more" });
    expect(r.size).toBe("Instagram Feed post");
  });
  it("skips TikTok (its step takes a video) and a size with no https link; none left is null", () => {
    expect(createDraftLink([v("t", "tiktok"), v("a", "facebook")], [m("t", "https://m/t.png"), m("a", "https://m/a.png")], {}, "l")!.size).toBe("Facebook Feed post");
    expect(createDraftLink([v("a", "facebook")], [m("a", "http://m/a.png")], {}, "l")).toBeNull();
    expect(createDraftLink([v("a", "facebook")], [], {}, "l")).toBeNull();
  });
  it("★a Story or Reel size never goes (Create writes a feed post): the next feed size does, and none left is null", () => {
    const media = [m("s", "https://m/s.png"), m("f", "https://m/f.png")];
    for (const key of ["story", "reel", null] as const) {
      expect(createDraftLink([v("s", "instagram", key, "Story"), v("f", "facebook")], media, {}, "l")!.size).toBe("Facebook Feed post");
      expect(createDraftLink([v("s", "instagram", key, "Story")], media, {}, "l")).toBeNull();
    }
  });
  it("★the shape and the state come from the api's own row, with its real keys (channel.placement.WxH)", () => {
    const row = (placement: string, format: "feed" | "story", state: "ready" | "published" = "ready") => {
      const key = `instagram.${placement}.1080x1920`;
      return { state: "ready" as const, version: { id: placement, key, state, label: "x", width: 1080, height: 1920 }, placement: { key, channel: "instagram", label: "x", placement, format, width: 1080, height: 1920, specRef: null, kind: "ready" as const } };
    };
    const go = (r: ReturnType<typeof row>) => createDraftLink(readyVersions([r], new Set([r.placement.key]), []), [m(r.version.id, "https://m/a.png")], {}, "l");
    expect(go(row("instagram_feed", "feed"))).not.toBeNull();
    expect(go(row("instagram_stories", "story"))).toBeNull();
    expect(go(row("instagram_feed", "feed", "published"))).toBeNull();
  });
  it("★a caption too long for an address is left out and says so; one that fits is carried whole", () => {
    const go = (text: string) => createDraftLink([v("a", "instagram")], [m("a", "https://m/a.png")], { instagram: text }, "l")!;
    const long = go("क".repeat(2_000));
    expect(read(long.href).searchParams.has("text")).toBe(false);
    expect(long.textLeftOut).toBe(true);
    expect(long.href.length).toBeLessThan(CREATE_TEXT_MAX);
    const fits = go("क".repeat(500));
    expect(read(fits.href).searchParams.get("text")).toHaveLength(500);
    expect(fits.textLeftOut).toBeUndefined();
  });
});
