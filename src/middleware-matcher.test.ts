import { readdirSync } from "node:fs";
import path from "node:path";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, middleware } from "./middleware";

/**
 * The middleware owns the CSP nonce, the coming-soon gate and the x-ph-* locale headers, so the matcher must skip
 * only the files this app really serves. It used to skip EVERY path with a dot (audit 2026-12-31), pages included.
 * Next's own matcher compiler is used, so this is the regex production runs, not a copy of it.
 */
const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

const root = path.resolve(__dirname, "..");
const filesUnder = (dir: string): string[] =>
  readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesUnder(`${dir}/${e.name}`) : [`${dir}/${e.name}`],
  );

// ★A file added to public/ that this fails on needs a line in the matcher: without one, the coming-soon gate 404s it.
const PUBLIC_URLS = filesUnder("public").map((f) => f.slice("public".length));

// The URLs src/app and Next itself generate, and the platform's own prefixes.
const GENERATED_URLS = [
  "/robots.txt",
  "/sitemap.xml",
  "/sitemaps/core.xml",
  "/sitemaps/shopify.xml",
  "/sitemaps/features.xml",
  "/sitemaps/integrations.xml",
  "/sitemaps/cms.xml",
  "/og/home.png",
  "/og/shopify-ai-seo.png",
  "/review-manifest.json",
  "/icon.svg",
  "/apple-icon.svg",
  "/favicon.ico",
  "/.well-known/security.txt",
  "/.well-known/vercel/flags",
  "/_next/static/chunks/main.js",
  "/_next/image",
  "/_vercel/insights/script.js",
  "/_vercel/speed-insights/script.js",
];

const DOTTED_PAGES = [
  "/a.b",
  "/features/linkedin.advocacy",
  "/dashboard/strategist/x.y",
  "/dashboard/pages/page.json",
  "/growth/confirm/eyJh.eyJz.c2ln",
  "/share/abc.def",
  "/fr-ca/shopify.html",
  "/index.html",
  // A static folder or file NAME is not enough: only the real file types under it are skipped.
  "/brand/about.us",
  "/email/preferences.v2",
  "/og/home.png/extra",
  "/sitemap.xml.bak",
  "/robots.txt-old",
  "/dashboard/icon.svg",
];

describe("the middleware matcher", () => {
  it("has public files to check, so the next test is not vacuous", () => {
    expect(PUBLIC_URLS).toContain("/.well-known/security.txt");
    expect(PUBLIC_URLS.length).toBeGreaterThan(50);
  });

  it("skips every file in public/", () => {
    expect(PUBLIC_URLS.filter(matches)).toEqual([]);
  });

  it("skips every generated static URL", () => {
    expect(GENERATED_URLS.filter(matches)).toEqual([]);
  });

  it("knows every route handler and icon file, so a new one gets a matcher decision", () => {
    const found = filesUnder("src/app").filter((f) => /\/(route\.tsx?|(icon|apple-icon|favicon|manifest|opengraph-image|twitter-image|sitemap|robots)\.\w+)$/.test(f));
    expect(found.sort()).toEqual([
      "src/app/(site)/opengraph-image.tsx", // served without an extension, so the middleware runs on it, as before
      "src/app/apple-icon.svg",
      "src/app/icon.svg",
      "src/app/og/[file]/route.tsx",
      "src/app/review-manifest.json/route.ts",
      "src/app/robots.ts",
      "src/app/sitemap.xml/route.ts",
      "src/app/sitemaps/[name]/route.ts",
    ]);
  });

  it.each(DOTTED_PAGES)("runs on the dotted page path %s", (url) => {
    expect(matches(url)).toBe(true);
  });

  it("still runs on ordinary pages", () => {
    for (const url of ["/", "/pricing", "/dashboard", "/dashboard/strategist/abc"]) expect(matches(url)).toBe(true);
  });

  it.each(DOTTED_PAGES)("drops the caller's x-ph-* headers on %s", (url) => {
    // Both halves together: Next runs the middleware on this path, and the middleware replaces what was sent.
    expect(matches(url)).toBe(true);
    const res = middleware(
      new NextRequest(`http://localhost:3000${url}`, { headers: { "x-ph-locale": "fr-ca", "x-ph-path": "/forged" } }),
    );
    expect(res.headers.get("x-middleware-request-x-ph-locale")).toBeNull();
    expect(res.headers.get("x-middleware-request-x-ph-path")).toBe(url);
    expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });
});
