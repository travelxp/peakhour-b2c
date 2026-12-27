import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** Requests > holiday hours "Why": rendered for real from a filled query cache. */
vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, api: { get: async () => { throw new Error("no network in this test"); } } }));
const { HolidayWhy } = await import("@/components/presence/holiday-why");
const { holidayWhyLine } = await import("@/lib/presence-edit");

const KEY = ["presence", "changes", "holiday-why", "c1"];
function html(seed?: (qc: QueryClient) => void) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity } } });
  seed?.(qc);
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(HolidayWhy, { changeId: "c1", label: "Acme" })));
}

describe("the holiday hours Why line", () => {
  it("★★★says last year's figure with the network's own name and the day", () => {
    const h = html((qc) => qc.setQueryData(KEY, { day: "2026-12-25", directions: 31 }));
    expect(h).toContain("Why: ");
    expect(h).toContain("Last year 31 customers asked Acme for directions on 25 Dec.");
  });
  it("★★★no figure (null), a failed read and a loading read draw no line at all, never a zero", () => {
    expect(html((qc) => qc.setQueryData(KEY, null))).toBe("");
    expect(html()).toBe("");
    expect(
      html((qc) => {
        qc.getQueryCache().build(qc, { queryKey: KEY }).setState({ status: "error", error: new Error("boom"), fetchStatus: "idle" } as never);
      }),
    ).toBe("");
    expect(holidayWhyLine("Acme", { day: "2026-12-25", directions: 0 })).toBeNull();
    expect(holidayWhyLine("Acme", { day: "nope", directions: 9 })).toBeNull();
  });
  it("one customer is singular", () => {
    expect(holidayWhyLine("Acme", { day: "2026-12-25", directions: 1 })).toBe("Last year 1 customer asked Acme for directions on 25 Dec.");
  });
});
