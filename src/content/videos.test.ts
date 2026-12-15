import { describe, expect, it } from "vitest";
import { GUMLET_ID_PATTERN, SITE_VIDEOS, gumletEmbedUrl } from "./videos";

describe("site video registry", () => {
  it.each(Object.entries(SITE_VIDEOS))("%s has a valid id, title, label and poster", (_key, v) => {
    expect(GUMLET_ID_PATTERN.test(v.gumletId)).toBe(true);
    expect(v.title.length).toBeGreaterThan(0);
    expect(v.playLabel.length).toBeGreaterThan(0);
    expect(v.poster).toMatch(/\.(jpe?g|png|webp)$/);
  });
  it("refuses an id that is not a Gumlet asset id", () => {
    expect(gumletEmbedUrl("ASSET ID/../x")).toBeNull();
    expect(gumletEmbedUrl("6b20ee5c88a003d73a6ed571")).toContain("https://play.gumlet.io/embed/6b20ee5c88a003d73a6ed571?");
  });
});
