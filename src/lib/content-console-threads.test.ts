import { describe, expect, it } from "vitest";
import { CHANNEL_PAGE, CONTENT_CHANNEL_KEYS, contentChannelKey } from "./content-console";

describe("Threads on Content", () => {
  it("is a Content channel with its own page", () => {
    expect(CONTENT_CHANNEL_KEYS).toContain("threads");
    expect(CHANNEL_PAGE.threads).toBe("/dashboard/content/threads");
  });

  it("maps the home summary's threads key, so its tile reads its real health", () => {
    expect(contentChannelKey("threads")).toBe("threads");
  });
});
