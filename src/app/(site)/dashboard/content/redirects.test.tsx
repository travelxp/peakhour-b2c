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

  it("a reuse set goes to where it is dealt with now, by its status", async () => {
    const { repurposedDestination: d } = await import("@/lib/needs-ok-link");
    expect(d("pending_approval", "abc")).toEqual({ href: "/dashboard/content/needs-ok?item=batch%3Aabc" });
    expect(d("approved", "abc")).toEqual({ href: "/dashboard/calendar" });
    expect(d("scheduled", "abc")).toEqual({ href: "/dashboard/calendar" });
    expect(d("published", "abc")).toEqual({ href: "/dashboard/content/results" });
    expect(d("draft", "abc")).toEqual({ href: "/dashboard/content/create?batch=abc" });
    // a failed one goes where a retry is offered: Create for a Create batch, else the Calendar
    expect(d("failed", "abc", true)).toEqual({ href: "/dashboard/content/create?batch=abc" });
    expect(d("failed", "abc")).toEqual({ href: "/dashboard/calendar" });
    // closed ones are not open anywhere: they say what happened, and never point at Needs your OK as the row
    for (const [status, word] of [["skipped", /skipped/], ["discarded", /discarded/], ["expired", /ran out of time/], ["mystery", /not open anywhere/]] as const) {
      const r = d(status, "abc");
      expect("gone" in r && r.gone.title).toMatch(word);
    }
  });
});
