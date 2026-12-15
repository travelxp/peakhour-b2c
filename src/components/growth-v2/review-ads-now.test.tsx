// @vitest-environment jsdom
/**
 * "Review LinkedIn ads now" on Decisions: the price on the button, what a press sends, and what the person is told.
 * Only the api client is a double. The hook, the button and the notice are the real ones, rendered in jsdom.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  get: vi.fn<(path: string) => Promise<unknown>>(),
  post: vi.fn<(path: string, body?: unknown) => Promise<unknown>>(),
  auth: { business: { _id: "biz-1" } as { _id: string }, role: "owner" as string },
}));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: h.post } }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ isAuthenticated: true, business: h.auth.business, org: { _id: "org-1" }, orgs: [{ _id: "org-1", role: h.auth.role }] }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { ApiError } = await import("@/lib/api");
const { ReviewAdsButton, ReviewAdsNotice, useAdsReview } = await import("./review-ads-now");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Host() {
  const review = useAdsReview();
  return (
    <>
      <ReviewAdsButton review={review} />
      <ReviewAdsNotice review={review} />
    </>
  );
}

let root: Root;
let host: HTMLElement;
let qc: QueryClient;
const flush = async () => {
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
async function mount() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <Host />
      </QueryClientProvider>,
    );
  });
  await flush();
}
const btn = () => document.body.querySelector("button") as HTMLButtonElement;
const text = () => document.body.textContent ?? "";
async function press() {
  await act(async () => btn().click());
  await flush();
}

const rateCard = (row?: { creditMultiplier: number; free?: boolean }) => ({
  useCases: row ? [{ useCase: "growth.optimizer_learn", label: "x", pillar: "growth", description: null, free: false, ...row }] : [],
});
function serve(card: unknown) {
  h.get.mockImplementation(async (path: string) => {
    if (path.includes("rate-card")) return card;
    throw new Error(`unplanned GET ${path}`);
  });
}

beforeEach(() => {
  h.get.mockReset();
  h.post.mockReset();
  h.auth.business = { _id: "biz-1" };
  h.auth.role = "owner";
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

describe("the price on the button", () => {
  it("★reads the rate card: 'Review LinkedIn ads now · N Peaks', and the figure is the card's", async () => {
    serve(rateCard({ creditMultiplier: 77 }));
    await mount();
    expect(btn().textContent).toContain("Review LinkedIn ads now");
    expect(btn().textContent).toContain("77 Peaks");
    expect(btn().disabled).toBe(false);
  });

  it("★no row on the card: greyed, 'price not set', and a press sends nothing", async () => {
    serve(rateCard());
    await mount();
    expect(btn().textContent).toContain("price not set");
    expect(btn().disabled).toBe(true);
    await press();
    expect(h.post).not.toHaveBeenCalled();
  });

  it("a viewer cannot press it, and is told why", async () => {
    h.auth.role = "viewer";
    serve(rateCard({ creditMultiplier: 55 }));
    await mount();
    expect(btn().disabled).toBe(true);
    expect(text()).toContain("takes an editor role");
  });
});

describe("a press", () => {
  it("★sends one POST to the run route and says how many decisions are waiting", async () => {
    serve(rateCard({ creditMultiplier: 55 }));
    h.post.mockResolvedValue({ created: true, runId: "r1", proposalCount: 2, deferredCount: 0, councilUnavailable: 0 });
    await mount();
    await press();
    expect(h.post.mock.calls.map((c) => c[0])).toEqual(["/v1/growth/adjustments/run"]);
    expect(text()).toContain("2 new decisions are waiting on you");
  });

  it("★a double click while it runs sends one request, and the button says it is running", async () => {
    serve(rateCard({ creditMultiplier: 55 }));
    let release: (v: unknown) => void = () => {};
    h.post.mockReturnValue(new Promise((r) => (release = r)));
    await mount();
    await act(async () => {
      btn().click();
      btn().click();
    });
    expect(h.post).toHaveBeenCalledTimes(1);
    expect(btn().disabled).toBe(true);
    expect(btn().textContent).toContain("Reviewing…");
    expect(text()).toContain("Reviewing your LinkedIn ads");
    await act(async () => release({ created: false, reason: "already_ran" }));
    await flush();
    expect(btn().disabled).toBe(false);
  });

  it("★a remount while a review is out does not start a second one", async () => {
    serve(rateCard({ creditMultiplier: 55 }));
    let release: (v: unknown) => void = () => {};
    h.post.mockReturnValue(new Promise((r) => (release = r)));
    await mount();
    await press();
    await act(async () => root.unmount());
    host.remove();
    await mount();
    expect(btn().disabled).toBe(true);
    await press();
    expect(h.post).toHaveBeenCalledTimes(1);
    await act(async () => release({ created: false, reason: "no_data" }));
    await flush();
    expect(btn().disabled).toBe(false);
  });

  it("★'nothing new' says nothing was charged", async () => {
    serve(rateCard({ creditMultiplier: 55 }));
    h.post.mockResolvedValue({ created: false, reason: "already_ran" });
    await mount();
    await press();
    expect(text()).toContain("already reviewed this week. Nothing was charged.");
  });

  it("★low Peaks: the api's 402 shows the paused line with Add Peaks, and nothing was charged", async () => {
    serve(rateCard({ creditMultiplier: 55 }));
    h.post.mockRejectedValue(new ApiError("CREDITS_EXHAUSTED", "x", 402));
    await mount();
    await press();
    expect(text()).toContain("your Peaks are low");
    expect(text()).toContain("Nothing was charged");
    expect(document.body.querySelector('a[href="/dashboard/peaks"]')?.textContent).toBe("Add Peaks");
  });

  it("★a failed review says Try again, keeps the price on the button, and a second press asks again", async () => {
    serve(rateCard({ creditMultiplier: 55 }));
    h.post.mockRejectedValueOnce(new ApiError("OPTIMIZER_FAILED", "x", 500));
    await mount();
    await press();
    expect(text()).toContain("Couldn't run the review");
    expect(btn().textContent).toContain("Try again");
    expect(btn().textContent).toContain("55 Peaks");
    h.post.mockResolvedValueOnce({ created: true, runId: "r", proposalCount: 0, deferredCount: 0, councilUnavailable: 0 });
    await press();
    expect(h.post).toHaveBeenCalledTimes(2);
    expect(text()).toContain("Nothing needs to change");
  });

  it("★a denied channel points to Autonomy", async () => {
    serve(rateCard({ creditMultiplier: 55 }));
    h.post.mockRejectedValue(new ApiError("CHANNEL_DENIED", "x", 409));
    await mount();
    await press();
    expect(document.body.querySelector('a[href="/dashboard/settings/autonomy"]')).not.toBeNull();
  });

  it("★a business switch drops the old business's answer", async () => {
    serve(rateCard({ creditMultiplier: 55 }));
    h.post.mockResolvedValue({ created: false, reason: "already_ran" });
    await mount();
    await press();
    expect(text()).toContain("already reviewed");
    h.auth.business = { _id: "biz-2" };
    await act(async () => {
      root.render(
        <QueryClientProvider client={qc}>
          <Host />
        </QueryClientProvider>,
      );
    });
    await flush();
    expect(text()).not.toContain("already reviewed");
    expect(btn().disabled).toBe(false);
  });
});
