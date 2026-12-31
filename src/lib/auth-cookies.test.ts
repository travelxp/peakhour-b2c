import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { b2cAccessCookieName, b2cRefreshCookieName, hasSessionCookie, sessionCookiesReach } from "./auth-cookies";

/**
 * Must stay byte-identical to peakhour-api's resolution (auth/site.ts): not preview -> bare names (production),
 * preview -> `feature-<n>_` on feature-<n>.peakhour.ai, `dev_` on every other preview host. If these drift from the
 * API, the coming-soon middleware's soft-session bypass reads a cookie the API never wrote.
 */
describe("b2c auth cookie names", () => {
  const prev = process.env.VERCEL_ENV;
  beforeEach(() => {
    delete process.env.VERCEL_ENV;
  });
  afterEach(() => {
    if (prev === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prev;
  });

  it("no VERCEL_ENV (local) -> bare names", () => {
    expect(b2cAccessCookieName("localhost")).toBe("access_token");
    expect(b2cRefreshCookieName("localhost")).toBe("refresh_token");
  });

  it("production and development -> bare names, whatever the host", () => {
    process.env.VERCEL_ENV = "production";
    expect(b2cAccessCookieName("peakhour.ai")).toBe("access_token");
    expect(b2cAccessCookieName("feature-1.peakhour.ai")).toBe("access_token");
    process.env.VERCEL_ENV = "development";
    expect(b2cAccessCookieName("dev.peakhour.ai")).toBe("access_token");
  });

  it("preview on dev.peakhour.ai (or any non-feature host) -> dev_ names", () => {
    process.env.VERCEL_ENV = "preview";
    expect(b2cAccessCookieName("dev.peakhour.ai")).toBe("dev_access_token");
    expect(b2cRefreshCookieName("dev.peakhour.ai")).toBe("dev_refresh_token");
    expect(b2cAccessCookieName("some-branch-abc.vercel.app")).toBe("dev_access_token");
    expect(b2cAccessCookieName(undefined)).toBe("dev_access_token");
    expect(b2cAccessCookieName("feature-1.peakhour.ai.evil.example")).toBe("dev_access_token");
  });

  it("preview on feature-<n>.peakhour.ai -> feature-<n>_ names", () => {
    process.env.VERCEL_ENV = "preview";
    expect(b2cAccessCookieName("feature-3.peakhour.ai")).toBe("feature-3_access_token");
    expect(b2cRefreshCookieName("Feature-3.peakhour.ai:443")).toBe("feature-3_refresh_token");
  });
});

describe("hasSessionCookie", () => {
  afterEach(() => vi.unstubAllEnvs());
  const has = (host: string, jar: Record<string, string>) => hasSessionCookie(host, (n) => jar[n]);

  it("is true for either cookie of THIS site only, and for a host with a port", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(has("dev.peakhour.ai", { dev_access_token: "x" })).toBe(true);
    expect(has("feature-3.peakhour.ai:443", { "feature-3_refresh_token": "x" })).toBe(true);
    expect(has("dev.peakhour.ai", { access_token: "x", "feature-3_refresh_token": "x" })).toBe(false);
    expect(has("dev.peakhour.ai", { dev_access_token: "" })).toBe(false);
    expect(has("dev.peakhour.ai", {})).toBe(false);
  });
});

describe("whether the api's session cookies reach this site's server", () => {
  it("does for one host and for two hosts under peakhour.ai", () => {
    expect(sessionCookiesReach("peakhour.ai", "https://api.peakhour.ai")).toBe(true);
    expect(sessionCookiesReach("feature-2.peakhour.ai", "https://feature-api.peakhour.ai")).toBe(true);
    expect(sessionCookiesReach("localhost:3000", "http://localhost:4000")).toBe(true);
  });

  it("does not where the server cannot tell, so the browser asks", () => {
    expect(sessionCookiesReach("localhost:3000", "https://api.peakhour.ai")).toBe(false);
    expect(sessionCookiesReach("some-preview.vercel.app", "https://api.peakhour.ai")).toBe(false);
    expect(sessionCookiesReach("notpeakhour.ai", "https://api.peakhour.ai")).toBe(false);
    expect(sessionCookiesReach("peakhour.ai", "")).toBe(false);
    expect(sessionCookiesReach(null, "https://api.peakhour.ai")).toBe(false);
  });
});
