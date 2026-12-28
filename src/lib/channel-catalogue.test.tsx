import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { CHANNEL_CATALOGUE, channelEntry, channelName } from "./channel-catalogue";
import { ChannelLogo } from "@/components/console/channel-logo";
import { BRAND_COLORS } from "@/components/brand/brand-colors";

const REQUIRED = ["wordpress", "instagram", "facebook", "messenger", "threads", "whatsapp", "whatsapp_status", "google_search", "google_shopping", "youtube", "linkedin", "x", "tiktok", "beehiiv", "email", "google_business"];

describe("channel catalogue", () => {
  it("lists every app once, in the agreed set", () => {
    expect(CHANNEL_CATALOGUE.map((c) => c.key).sort()).toEqual([...REQUIRED].sort());
  });
  it.each(CHANNEL_CATALOGUE.map((c) => [c.key, c] as const))("%s renders a real logo asset, never typed letters", (_k, entry) => {
    const logo = entry.logo;
    if (logo.kind === "file") {
      const file = join(process.cwd(), "public", logo.src);
      expect(existsSync(file), `${logo.src} must exist`).toBe(true);
      expect(readFileSync(file, "utf8")).toMatch(/<path\b/);
    }
    const html = renderToStaticMarkup(<ChannelLogo channel={entry.key} showName />);
    // Either an <img> of a brand file, or inline artwork with a <path>; the name sits in a span beside it.
    expect(html).toMatch(/<img\b[^>]*src="\/brands\/|<svg\b[\s\S]*<path\b/);
    expect(html).toContain(entry.name);
    // The artwork itself carries no <text> (a typed letter in a box).
    expect(html).not.toMatch(/<text\b/);
  });
  it("a black mark (X, Threads, TikTok) is drawn light on a dark background, never black on black", () => {
    // X is inline artwork: its colour follows the text colour. Threads and TikTok are black files: they are inverted in the dark theme.
    expect(renderToStaticMarkup(<ChannelLogo channel="x" />)).toContain("color:var(--foreground)");
    expect(renderToStaticMarkup(<ChannelLogo channel="x" />)).not.toContain(BRAND_COLORS.x);
    for (const k of ["threads", "tiktok"]) expect(renderToStaticMarkup(<ChannelLogo channel={k} />)).toMatch(/<img\b[^>]*class="[^"]*dark:invert/);
    // a coloured mark keeps its own colour and is never inverted
    expect(renderToStaticMarkup(<ChannelLogo channel="linkedin" />)).toContain(BRAND_COLORS.linkedin);
    expect(renderToStaticMarkup(<ChannelLogo channel="messenger" />)).not.toContain("dark:invert");
  });
  it("names are apps, not companies", () => {
    expect(CHANNEL_CATALOGUE.some((c) => /^meta$/i.test(c.name))).toBe(false);
    expect(channelName("twitter")).toBe("X");
    expect(channelEntry("Google")?.key).toBe("google_search");
    expect(channelName("nonesuch")).toBe("nonesuch");
  });
});
