import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

type Page = (arg?: unknown) => unknown;

/** The pre-redesign Content routes are stubs: each one sends the visitor to the page that took its job. */
describe("Content redirects", () => {
  const cases: Array<[string, () => Promise<{ default: unknown }>, string]> = [
    ["facebook comments", () => import("./facebook/comments/page"), "/dashboard/content/comments?channel=facebook"],
    ["instagram comments", () => import("./instagram/comments/page"), "/dashboard/content/comments?channel=instagram"],
  ];
  it.each(cases)("%s goes to its new home", async (_n, load, to) => {
    const mod = await load();
    expect(() => (mod.default as Page)()).toThrow(`REDIRECT ${to}`);
  });

  const queryCases: Array<[string, () => Promise<{ default: unknown }>, string]> = [
    ["ledger", () => import("./ledger/page"), "/dashboard/content/results"],
    ["strategist", () => import("../strategist/page"), "/dashboard/content/plan"],
    ["news", () => import("./news/page"), "/dashboard/content/plan/news"],
    ["seasonal-events", () => import("./seasonal-events/page"), "/dashboard/content/plan/holidays"],
    ["sources", () => import("./sources/page"), "/dashboard/content/plan/sources"],
  ];
  it.each(queryCases)("%s goes to its new home and keeps the query string", async (_n, load, to) => {
    const mod = await load();
    await expect((mod.default as Page)({ searchParams: Promise.resolve({}) })).rejects.toThrow(`REDIRECT ${to}`);
    await expect((mod.default as Page)({ searchParams: Promise.resolve({ window: "30d", kind: "news" }) })).rejects.toThrow(`REDIRECT ${to}?window=30d&kind=news`);
  });

  it("sources keeps its search params", async () => {
    const mod = await import("./sources/page");
    await expect((mod.default as Page)({ searchParams: Promise.resolve({ add: "1" }) })).rejects.toThrow("REDIRECT /dashboard/content/plan/sources?add=1");
  });

  it("a reuse set goes to where it is dealt with now: Needs your OK while waiting, the Calendar once approved, Results once published", async () => {
    const { repurposedDestination } = await import("@/lib/needs-ok-link");
    expect(repurposedDestination("pending_approval", "abc")).toBe("/dashboard/content/needs-ok?item=batch%3Aabc");
    expect(repurposedDestination("approved", "abc")).toBe("/dashboard/calendar");
    expect(repurposedDestination("published", "abc")).toBe("/dashboard/content/results");
  });
});
