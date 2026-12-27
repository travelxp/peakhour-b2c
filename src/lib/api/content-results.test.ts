import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { get } }));

import { contentResultsApi } from "./content-results";

beforeEach(() => get.mockReset().mockResolvedValue({}));

describe("contentResultsApi", () => {
  it("asks for the window and, when compare is on, the window before", async () => {
    await contentResultsApi.read({ from: "2026-11-01", to: "2026-11-28", prevFrom: "2026-10-04", prevTo: "2026-10-31", rankBy: "sales", limit: 50 });
    const url = get.mock.calls[0][0] as string;
    expect(url.startsWith("/v1/content/post-results?")).toBe(true);
    const q = new URLSearchParams(url.split("?")[1]);
    expect(Object.fromEntries(q)).toEqual({ from: "2026-11-01", to: "2026-11-28", prevFrom: "2026-10-04", prevTo: "2026-10-31", rankBy: "sales", limit: "50" });
  });
  it("sends no prior window when compare is off, and never half of one", async () => {
    await contentResultsApi.read({ from: "2026-11-01", to: "2026-11-28", prevFrom: null, prevTo: null });
    await contentResultsApi.read({ from: "2026-11-01", to: "2026-11-28", prevFrom: "2026-10-04", prevTo: null });
    for (const [url] of get.mock.calls) {
      const q = new URLSearchParams((url as string).split("?")[1]);
      expect(q.has("prevFrom")).toBe(false);
      expect(q.has("prevTo")).toBe(false);
    }
  });
  it("reads a page's follower series by platform and days", async () => {
    await contentResultsApi.followers("facebook", 30);
    expect(get).toHaveBeenCalledWith("/v1/content/post-results/followers?platform=facebook&days=30");
  });
});
