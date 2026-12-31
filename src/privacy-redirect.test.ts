import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * The WordPress plugin already installed on merchants' sites, and its WordPress.org page, link to /privacy. The policy
 * lives at /privacy-policy, so the short address has to keep answering with a permanent redirect.
 */
const { nextConfig } = await import("../next.config");

describe("/privacy", () => {
  it("redirects permanently to the Privacy Policy", async () => {
    expect(await nextConfig.redirects!()).toContainEqual({ source: "/privacy", destination: "/privacy-policy", permanent: true });
    expect(existsSync(join(__dirname, "app", "(site)", "privacy-policy", "page.tsx"))).toBe(true);
  });

  it("does not redirect /dpa: there is no Data Processing Agreement page to send it to", async () => {
    expect((await nextConfig.redirects!()).map((r) => r.source)).not.toContain("/dpa");
  });
});
