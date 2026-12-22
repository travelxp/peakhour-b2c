import { describe, expect, it } from "vitest";
import { isSameSitePath } from "./same-site-path";

describe("isSameSitePath", () => {
  it("keeps real app paths", () => {
    for (const p of ["/", "/ok/path?x=1#y", "/dashboard/growth/campaigns/c1", "/a%20b"]) expect(isSameSitePath(p), p).toBe(true);
  });
  it("refuses every way off the site", () => {
    for (const p of ["/\\evil.com", "/%5cevil.com", "/%5Cevil.com", "/%2f%2fevil.com", "/%2Fevil.com", "//evil", "/a//b", "/a/\\b", "/a\\b", "/a\tb", "/a b", "/a\nb", "/\u0000", "/a\u2028b", "https://x.test", "evil", "", "#x"]) {
      expect(isSameSitePath(p), JSON.stringify(p)).toBe(false);
    }
    for (const v of [null, undefined, 3, {}]) expect(isSameSitePath(v)).toBe(false);
  });
});
