import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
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

// ★Full screen did nothing on the home page film (2026-12-29): the site's Permissions-Policy said fullscreen=(self), which
// beats the iframe's own allowFullScreen for a player on another origin.
describe("site video headers", () => {
  it("lets the player's origin autoplay, go full screen and use picture-in-picture", () => {
    const config = JSON.parse(readFileSync("vercel.json", "utf8")) as { headers: { headers: { key: string; value: string }[] }[] };
    const policies = config.headers.flatMap((h) => h.headers).filter((h) => h.key === "Permissions-Policy");
    const origin = new URL(gumletEmbedUrl(SITE_VIDEOS["launch-film"].gumletId)!).origin;
    expect(policies.length).toBeGreaterThan(0);
    for (const { value } of policies) {
      for (const feature of ["autoplay", "fullscreen", "picture-in-picture"]) {
        expect(new RegExp(`${feature}=\\(([^)]*)\\)`).exec(value)?.[1], feature).toContain(`"${origin}"`);
      }
    }
  });
});
