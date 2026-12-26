// @vitest-environment jsdom
/**
 * Product reviews > Publish reply (M-3): the banner says what is true of each source, a published review shows what was posted, the answer stays readable when the list is read again, and a failed re-read
 * keeps the list.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  list: { data: undefined as unknown, isError: false, isPending: false, refetch: vi.fn() },
  draft: undefined as unknown,
  publish: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
const idle = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null };
const summary = { totalReviews: 2, analysedReviews: 0, pendingReviews: 0, respondedReviews: 0, averageRating: 4, ratingDistribution: {}, sentimentBreakdown: { positive: 0, negative: 0, neutral: 0, mixed: 0 }, topThemes: [] };
vi.mock("@/hooks/use-commerce-reputation", () => ({
  useReviewsSummary: () => ({ data: summary, isPending: false }),
  useReviewsList: () => h.list,
  useDraftResponse: () => ({ ...idle, data: h.draft }),
  useAnalyzeReviews: () => idle,
  useProposeFix: () => idle,
}));
vi.mock("@/hooks/use-commerce-console", () => ({ usePublishReply: () => ({ ...idle, mutateAsync: h.publish }), useReviewDone: () => idle, useReviewsWindow: () => ({ data: null, isError: false }) }));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => ({ peaks: 0, free: true }) }));
vi.mock("@/hooks/use-autonomy-page", () => ({ useOrgRole: () => "owner" }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata" }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));
vi.mock("@/components/console/price-button", () => ({ PriceButton: ({ children }: { children: React.ReactNode }) => <button>{children}</button> }));
vi.mock("@/components/console/window-picker", () => ({ useWindow: () => ({ compareLabel: "" }) }));
vi.mock("@/components/console/tile", () => ({ Tile: () => null, TileGrid: () => null }));
vi.mock("@/components/console/toolbar", () => ({ Toolbar: ({ onChange }: { onChange: (k: string) => void }) => <button data-all onClick={() => onChange("all")}>All</button> }));
vi.mock("@/components/console/queue-split", () => ({
  QueueSplit: ({ items, renderDetail }: { items: Array<{ id: string }>; renderDetail: (r: never) => React.ReactNode }) => <>{items.map((r) => <div key={r.id} data-row={r.id}>{renderDetail(r as never)}</div>)}</>,
}));
vi.mock("@/components/console/page-states", () => ({
  EmptyState: ({ title }: { title: string }) => <p>{title}</p>,
  LoadingState: () => <p>loading</p>,
  ErrorState: ({ what, onRetry }: { what: string; onRetry?: () => void }) => <button data-error onClick={onRetry}>Couldn&apos;t load {what}.</button>,
}));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => children, ConnectStore: () => null, isNoStore: () => false }));
vi.mock("@/components/commerce/judgeme-card", () => ({ JudgeMeCard: () => null }));
vi.mock("@/components/inbox/saved-reply-picker", () => ({ SavedReplyPicker: () => null, appendReply: (a: string) => a }));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { ReviewsPage } = await import("./reviews-page");

const review = (over: Record<string, unknown>) => ({ id: "r1", title: null, bodySnippet: "Nice", rating: 5, authorName: "A", sentiment: null, themes: [], reviewedAt: null, responseStatus: "drafted", responseDraft: "Thanks!", source: "woocommerce", canPublish: true, ...over });

let container: HTMLDivElement;
let root: Root;
const render = () => act(async () => root.render(<ReviewsPage />));
const press = () => act(async () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Publish reply")!.click());
const banner = () => container.querySelector('[data-testid="review-source-banner"]')?.textContent ?? "";
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.list = { data: { items: [review({})] }, isError: false, isPending: false, refetch: vi.fn() };
  h.draft = undefined;
  h.publish.mockReset();
  h.success.mockReset();
  h.error.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("Product reviews: publishing a reply", () => {
  it("the banner says Publish only for a source the api says can be published", async () => {
    await render();
    expect(banner()).toContain("Press Publish reply to post it on your product.");
    expect(banner()).not.toContain("you post it there");

    h.list.data = { items: [review({ canPublish: false }), review({ id: "r2", source: "judgeme" })] };
    await render();
    const [posts, manual] = [...container.querySelectorAll('[data-testid="review-source-banner"] p')].map((p) => p.textContent);
    expect(posts).toContain("Judge.me");
    expect(posts).not.toContain("WooCommerce");
    expect(manual).toContain("WooCommerce. Peakhour drafts the reply; you post it there");

    // one store of the source cannot, or the api did not say: never claimed
    h.list.data = { items: [review({}), review({ id: "r2", canPublish: undefined })] };
    await render();
    expect(banner()).not.toContain("Press Publish reply");
  });

  it("a published review shows what the server holds, not a draft made in this session", async () => {
    h.draft = { reviewId: "r1", draft: "A newer draft nobody posted" };
    h.list.data = { items: [review({ responseStatus: "published", responseDraft: "What is on the product" })] };
    await render();
    // a published review is not under "Needs a reply"
    act(() => container.querySelector<HTMLButtonElement>("[data-all]")!.click());
    expect(container.textContent).toContain("What is on the product");
    expect(container.textContent).not.toContain("A newer draft nobody posted");
  });

  it("a refusal is still said after the review has left the view", async () => {
    let fail!: (e: unknown) => void;
    h.publish.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    await render();
    await press();
    h.list.data = { items: [] };
    await render();
    await act(async () => fail({ code: "ALREADY_REPLIED", message: "This review already has a reply from your store." }));
    expect(h.error).toHaveBeenCalledWith("Couldn't publish the reply", expect.objectContaining({ description: "This review already has a reply from your store." }));
  });

  it("says when it could not confirm, and says a posted reply was posted, with the api's note", async () => {
    h.publish.mockRejectedValueOnce({ code: "REPLY_UNCONFIRMED", message: "May or may not be there." });
    await render();
    await press();
    expect(h.error).toHaveBeenCalledWith("Couldn't confirm the reply", expect.objectContaining({ description: "May or may not be there." }));
    h.publish.mockResolvedValueOnce({ status: "published", note: "Your store changed some words." });
    await press();
    expect(h.success).toHaveBeenCalledWith("Reply posted", expect.objectContaining({ description: "Your store changed some words." }));
    h.publish.mockRejectedValueOnce({ code: "REPLY_PROMISES_UNCONFIRMED", details: { promises: ["a refund"] } });
    h.error.mockReset();
    await press();
    expect(h.error).not.toHaveBeenCalled();
  });

  it("a failed re-read keeps the loaded reviews and offers a retry", async () => {
    h.list.isError = true;
    await render();
    expect(container.querySelector('[data-row="r1"]')).not.toBeNull();
    const retry = container.querySelector<HTMLButtonElement>("[data-error]")!;
    act(() => retry.click());
    expect(h.list.refetch).toHaveBeenCalled();
    h.list.data = undefined;
    await render();
    expect(container.querySelector('[data-row="r1"]')).toBeNull();
    expect(container.querySelector("[data-error]")).not.toBeNull();
  });
});
