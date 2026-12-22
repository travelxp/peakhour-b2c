import { describe, expect, it, vi } from "vitest";

const redirect = vi.fn((to: string) => {
  throw new Error(`REDIRECT ${to}`);
});
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));

async function target(run: () => unknown | Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (e) {
    const m = /^REDIRECT (.*)$/.exec((e as Error).message);
    if (m) return m[1]!;
    throw e;
  }
  throw new Error("did not redirect");
}

describe("old Growth routes redirect into Campaigns", () => {
  it("rules/audiences keeps its query string", async () => {
    const { default: Page } = await import("./rules/audiences/page");
    expect(await target(() => Page({ searchParams: Promise.resolve({ q: "gifts" }) }))).toBe("/dashboard/growth/campaigns/audiences?q=gifts");
    expect(await target(() => Page({ searchParams: Promise.resolve({}) }))).toBe("/dashboard/growth/campaigns/audiences");
  });
  it("rules/audiences/[id] keeps the id", async () => {
    const { default: Page } = await import("./rules/audiences/[id]/page");
    expect(await target(() => Page({ params: Promise.resolve({ id: "abc 1" }), searchParams: Promise.resolve({ q: "x" }) }))).toBe("/dashboard/growth/campaigns/audiences/abc%201?q=x");
  });
  it("rules/business moves beside Audiences and keeps its query string", async () => {
    const { default: Page } = await import("./rules/business/page");
    expect(await target(() => Page({ searchParams: Promise.resolve({}) }))).toBe("/dashboard/growth/campaigns/audiences/business");
    expect(await target(() => Page({ searchParams: Promise.resolve({ returnTo: "/x" }) }))).toBe("/dashboard/growth/campaigns/audiences/business?returnTo=%2Fx");
  });
  it("learning/creatives and learning/signals become the Ad creatives and Tracking tabs", async () => {
    const c = await import("./learning/creatives/page");
    const s = await import("./learning/signals/page");
    expect(await target(() => c.default({ searchParams: Promise.resolve({ filter: "approved", platform: "meta" }) }))).toBe("/dashboard/growth/campaigns/creatives?filter=approved&platform=meta");
    expect(await target(() => s.default({ searchParams: Promise.resolve({}) }))).toBe("/dashboard/growth/campaigns/tracking");
  });
});
