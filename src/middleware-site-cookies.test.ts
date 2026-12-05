import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";

/**
 * The coming-soon session bypass reads the access/refresh cookie by the site's own name. While the gate is on, a
 * signed-in session lets an app route through; the cookie must be the one this host's api session wrote.
 */
const keys = ["COMING_SOON", "VERCEL_ENV"] as const;
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of keys) saved[k] = process.env[k];
  process.env.COMING_SOON = "true";
  process.env.VERCEL_ENV = "preview";
});
afterEach(() => {
  for (const k of keys) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const gated = (host: string, cookie: string) => {
  const req = new NextRequest(`https://${host}/dashboard/drive`, { headers: { cookie } });
  return (middleware(req).headers.get("x-middleware-rewrite") ?? "").includes("/coming-soon");
};

describe("middleware reads the per-site session cookie", () => {
  it("on feature-3.peakhour.ai, feature-3_access_token opens the app and dev_access_token does not", () => {
    expect(gated("feature-3.peakhour.ai", "feature-3_access_token=x")).toBe(false);
    expect(gated("feature-3.peakhour.ai", "dev_access_token=x")).toBe(true);
  });
  it("on dev.peakhour.ai, dev_access_token opens the app and feature-3_access_token does not", () => {
    expect(gated("dev.peakhour.ai", "dev_access_token=x")).toBe(false);
    expect(gated("dev.peakhour.ai", "feature-3_access_token=x")).toBe(true);
  });
  it("the refresh cookie counts too", () => {
    expect(gated("feature-3.peakhour.ai", "feature-3_refresh_token=x")).toBe(false);
  });
});
