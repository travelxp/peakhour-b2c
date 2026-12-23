// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/** Product reviews > Top issues: each issue carries the api's Rising or Steady pill; no pill when the api could not date it. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const idle = { mutate: vi.fn(), isPending: false, variables: undefined };
vi.mock("@/hooks/use-commerce-reputation", () => ({ useAnalyzeReviews: () => idle, useProposeFix: () => idle, useDraftResponse: () => idle, useReviewsList: () => ({}), useReviewsSummary: () => ({}) }));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => ({ peaks: 0, free: true }) }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata" }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));
vi.mock("@/components/console/price-button", () => ({ PriceButton: ({ children }: { children: React.ReactNode }) => <button>{children}</button> }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => children, ConnectStore: () => null, isNoStore: () => false }));
vi.mock("@/components/commerce/judgeme-card", () => ({ JudgeMeCard: () => null }));
vi.mock("@/components/inbox/saved-reply-picker", () => ({ SavedReplyPicker: () => null, appendReply: (a: string) => a }));
vi.mock("@/components/console/window-picker", () => ({ useWindow: () => ({}) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { TopIssues } = await import("./reviews-page");

const theme = (over: Record<string, unknown>) => ({ theme: "t", count: 4, negativeCount: 4, trend: "steady", recentCount: 1, priorCount: 3, firstMentionAt: "2026-10-01T00:00:00Z", ...over });
const summary = (topThemes: unknown[]) => ({ totalReviews: 312, analysedReviews: 38, pendingReviews: 0, respondedReviews: 34, averageRating: 4.6, ratingDistribution: {}, sentimentBreakdown: { positive: 1, negative: 0, neutral: 0, mixed: 0 }, topThemes }) as never;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const rows = () => [...container.querySelectorAll("li")];

describe("Top issues trend pill", () => {
  it("Rising says 'all since' the first day, in the business's zone; Steady is plain; an undated issue has no pill", async () => {
    await act(() =>
      root.render(
        <TopIssues
          s={summary([
            theme({ theme: "dented_box", count: 6, trend: "rising", recentCount: 6, priorCount: 0, firstMentionAt: "2026-11-19T20:00:00Z" }),
            theme({ theme: "slow_delivery" }),
            theme({ theme: "no_dates", trend: null, recentCount: 0, priorCount: 0, firstMentionAt: null }),
          ])}
        />,
      ),
    );
    const [rising, steady, undated] = rows();
    expect(rising!.textContent).toContain("Rising");
    expect(rising!.textContent).toContain("all since 20 Nov");
    expect(steady!.textContent).toContain("Steady");
    expect(steady!.textContent).not.toContain("all since");
    expect(undated!.textContent).not.toMatch(/Rising|Steady/);
  });

  it("names the product only when the api names it, and counts the window's new reviews", async () => {
    await act(() =>
      root.render(
        <TopIssues
          s={{ ...(summary([theme({ theme: "dented_box", count: 6, trend: "rising", recentCount: 6, firstMentionAt: "2026-11-19T20:00:00Z", product: { id: "p1", name: "Christmas festive hamper" } }), theme({ theme: "slow_delivery", count: 4, product: null })]) as object), reviewsInWindow: 38 } as never}
        />,
      ),
    );
    const [named, unnamed] = rows();
    expect(named!.textContent).toContain("Christmas festive hamper · 6 reviews, all since 20 Nov");
    expect(unnamed!.textContent).not.toContain("·");
    expect(container.textContent).toContain("from 38 new reviews");
    expect(container.textContent).not.toContain("analysed reviews");
  });

  it("an older api that sends no trend shows no pill", async () => {
    await act(() => root.render(<TopIssues s={summary([{ theme: "x", count: 2, negativeCount: 1 }])} />));
    expect(container.textContent).not.toMatch(/Rising|Steady/);
  });
});
