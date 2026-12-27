import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Presence > Reviews "Show the 2": the similar-reviews strip, rendered for real (static markup from a filled query cache, as the other Presence tests do).
 * Killer titles are load-bearing: the PR body lists the mutations.
 */
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: unknown }) => createElement("a", { href }, children as never) }));
vi.mock("sonner", () => ({ toast: { success: () => undefined, error: () => undefined } }));
vi.mock("@/hooks/use-now", () => ({ useNow: () => 0 }));
vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, api: { get: async () => { throw new Error("no network in this test"); } } }));

const { SimilarStrip } = await import("@/components/presence/review-card-extras");
const { similarLine } = await import("@/lib/presence-reviews");

const SIMILAR = { topic: "delivery", count: 2, ids: ["a1", "b2"] };
const KEY = ["presence", "reviews", "similar", "a1,b2"];
const ROW = (id: string, name: string, reply: string) => ({ _id: id, source: "net", status: "resolved", createdAt: "2026-11-01T00:00:00Z", subject: `New 2★ review from ${name}`, body: "Delivery was late.", review: { rating: 2, replyPublished: reply } });

function html(opts: { open: boolean; seed?: (qc: QueryClient) => void; similar?: typeof SIMILAR }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity } } });
  opts.seed?.(qc);
  const similar = opts.similar ?? SIMILAR;
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(SimilarStrip, { similar, line: similarLine(similar)!, defaultOpen: opts.open })));
}

describe("the similar-reviews strip", () => {
  it("★★★closed: says the drawn line, free, and offers Show the 2 without reading anything", () => {
    const h = html({ open: false });
    expect(h).toContain("You answered a similar delivery review twice this month.");
    expect(h).toContain("Open them to keep this reply consistent. Free.");
    expect(h).toContain("Show the 2");
    expect(h).not.toContain("Reviews you answered");
  });
  it("★★★open: shows each answered review and the reply that went out", () => {
    const h = html({ open: true, seed: (qc) => qc.setQueryData(KEY, { items: [ROW("a1", "Jo Smith", "So sorry, Jo."), ROW("b2", "Ann Lee", "Thank you, Ann.")] }) });
    expect(h).toContain("Reviews you answered");
    expect(h).toContain("Jo Smith");
    expect(h).toContain("So sorry, Jo.");
    expect(h).toContain("Ann Lee");
    expect(h).toContain("Hide");
  });
  it("★★a read that failed says so and offers Try again, never an empty list", () => {
    const h = html({
      open: true,
      seed: (qc) => {
        const q = qc.getQueryCache().build(qc, { queryKey: KEY });
        q.setState({ status: "error", error: new Error("boom"), fetchStatus: "idle" } as never);
      },
    });
    expect(h).toContain("could not read those reviews");
    expect(h).toContain("Try again");
    expect(h).not.toContain("no longer available");
  });
  it("loading is said, not drawn as nothing", () => {
    expect(html({ open: true })).toContain("Loading the reviews you answered");
  });
  it("with no ids from the api there is nothing to open: the line stands, no Show button", () => {
    const h = html({ open: false, similar: { topic: "delivery", count: 2, ids: [] } });
    expect(h).toContain("twice this month");
    expect(h).not.toContain("Show the");
  });
});
