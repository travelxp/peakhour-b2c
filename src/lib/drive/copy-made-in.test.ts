import { describe, expect, it } from "vitest";
import type { MediaItem } from "@/lib/api/media";
import { metaLine } from "./copy";

const file = (over: Partial<MediaItem> = {}): MediaItem => ({ sizeBytes: 2048, width: 1080, height: 1350, source: "ai_generated", ...over }) as MediaItem;

describe("who made a file, in the line under its name", () => {
  it("a file Studio made says so, from its own marker", () => {
    expect(metaLine(file({ madeIn: "studio" }))).toContain("Made in Studio");
    expect(metaLine(file({ madeIn: "studio" }))).not.toContain("Made by Peakhour");
  });
  it("another AI file still says it was made by Peakhour, and an upload says who added it", () => {
    expect(metaLine(file())).toContain("Made by Peakhour");
    expect(metaLine(file({ source: "uploaded", uploadedBy: { userName: "Asha" } }))).toContain("Added by Asha");
  });
});
