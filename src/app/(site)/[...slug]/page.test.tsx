import { existsSync, readFileSync } from "node:fs";
// One visit reads a CMS page once, even across the second render Next runs for an
// error response (2026-12-31): a second read was a second wait and a second call.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ headers: new Headers(), read: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => h.headers }));
vi.mock("@/lib/marketing-pages", () => ({ getMarketingPage: h.read }));
vi.mock("@/components/shared/header", () => ({ Header: () => null }));
vi.mock("@/components/shared/footer", () => ({ Footer: () => null }));

import MarketingCatchAll, { generateMetadata } from "./page";

const params = Promise.resolve({ slug: ["guides", "x"] });

beforeEach(() => {
  h.headers = new Headers({ host: "Site.Test" });
  h.read.mockReset().mockRejectedValue(new Error("marketing page 500"));
});

describe("a CMS page that cannot be read", () => {
  it("is asked for once in a visit, however often Next renders it", async () => {
    for (const render of [generateMetadata, MarketingCatchAll, generateMetadata, MarketingCatchAll]) {
      await expect(render({ params })).rejects.toThrow("500");
    }
    expect(h.read).toHaveBeenCalledTimes(1);
    expect(h.read).toHaveBeenCalledWith("guides/x", "en", "site.test");
  });

  it("is asked for again on the next visit", async () => {
    await expect(MarketingCatchAll({ params })).rejects.toThrow();
    h.headers = new Headers({ host: "site.test" });
    await expect(MarketingCatchAll({ params })).rejects.toThrow();
    expect(h.read).toHaveBeenCalledTimes(2);
  });
});

// error.tsx: a boundary above the page would send 200 before a failed read is known.
it("has no loading boundary above it", () => {
  for (const dir of ["src/app/(site)", "src/app/(site)/[...slug]"]) {
    for (const file of ["loading.tsx", "template.tsx"]) expect(existsSync(`${dir}/${file}`)).toBe(false);
  }
  expect(readFileSync("src/app/(site)/layout.tsx", "utf8")).not.toContain("Suspense");
});
