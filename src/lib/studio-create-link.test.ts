import { describe, expect, it } from "vitest";
import { createDraftLink } from "./studio-publish";

const v = (id: string, channel: string) => ({ id, channel, label: "Feed post" });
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
});
