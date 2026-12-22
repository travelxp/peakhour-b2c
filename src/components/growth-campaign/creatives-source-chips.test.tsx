// @vitest-environment jsdom
/**
 * The "Where it came from" chips keep their counts while one source is chosen: the api's `bySource` follows the channel only, never the source,
 * so choosing Studio does not blank or zero the other two.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ listCreatives: vi.fn(), search: { value: "source=studio" }, insights: { items: {} as Record<string, unknown> } }));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/dashboard/growth/campaigns/creatives", useSearchParams: () => new URLSearchParams(h.search.value) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }), useOptionalAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: "owner" }] }) }));
vi.mock("@/hooks/use-creative-insights", () => ({ useCreativeInsights: () => ({ items: h.insights.items, isPending: false, isError: false }) }));
vi.mock("./creative-insights-panels", () => ({ BestAdsTraits: () => null, PlacementPreviews: () => null, TiredLine: () => null, WriteNewAds: () => null }));
vi.mock("./google-callouts", () => ({ GoogleCallouts: () => null }));
vi.mock("@/lib/api/growth", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/growth")>();
  return { ...actual, growthApi: new Proxy(actual.growthApi, { get: (t, k: string) => (k === "listCreatives" ? h.listCreatives : (t as never as Record<string, unknown>)[k]) }) };
});

const { CreativesView } = await import("./creatives-view");

let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => {
  h.listCreatives.mockReset();
  act(() => root.unmount());
  container.remove();
});

const mount = async () => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CreativesView />
      </QueryClientProvider>,
    );
  });
  // the tired scan reads page after page by itself: let it run to its cap
  for (let i = 0; i < 14; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 15)); });
};

describe("Getting tired scan", () => {
  it("★says it checked only the newest N when the scan stopped at its page cap, also when it found some", async () => {
    h.search.value = "filter=tired";
    let n = 0;
    h.listCreatives.mockImplementation(async () => {
      n += 1;
      const item = { id: `c${n}`, source: "peakhour", platform: "google_ads", format: null, status: "deployed", angle: null, landingUrl: null, headlines: ["H"], bodyTexts: [], descriptions: [], ctas: [], imageBriefs: [], videoUrl: null, preflight: null, rationale: null, retiredReason: null, approvalState: "not_approved", assetsHash: "x", coverageGap: null, approval: null, canApprove: false, canWithdraw: false, createdAt: null };
      return { creatives: [item], nextCursor: `n${n}`, summary: n === 1 ? { total: 50, viewTotal: 50, inForce: 0, inForceByPlatform: {}, approvedUnusable: 0, approvable: 0, awaitingReview: 0, changedSinceApproved: 0, running: 50, retired: 0, bySource: { studio: 0, post: 0, peakhour: 50 } } : null };
    });
    h.insights.items = { c1: { placements: [], tired: { state: "tired" } } };
    await mount();
    expect(h.listCreatives.mock.calls.length).toBe(10);
    expect(container.querySelector('[data-slot="tired-unread"]')?.textContent).toContain("Checked the newest 10 creatives");
    h.insights.items = {};
    h.search.value = "source=studio";
  });
});

describe("Getting tired scan failing", () => {
  it("★a page that fails to load mid-scan is 'couldn't check all of them' with a retry, never 'none are tired'", async () => {
    h.search.value = "filter=tired";
    let n = 0;
    h.listCreatives.mockImplementation(async () => {
      n += 1;
      if (n >= 2) throw new Error("down");
      const item = { id: "c1", source: "peakhour", platform: "google_ads", format: null, status: "deployed", angle: null, landingUrl: null, headlines: ["H"], bodyTexts: [], descriptions: [], ctas: [], imageBriefs: [], videoUrl: null, preflight: null, rationale: null, retiredReason: null, approvalState: "not_approved", assetsHash: "x", coverageGap: null, approval: null, canApprove: false, canWithdraw: false, createdAt: null };
      return { creatives: [item], nextCursor: "n1", summary: { total: 9, viewTotal: 9, inForce: 0, inForceByPlatform: {}, approvedUnusable: 0, approvable: 0, awaitingReview: 0, changedSinceApproved: 0, running: 9, retired: 0, bySource: { studio: 0, post: 0, peakhour: 9 } } };
    });
    h.insights.items = {};
    await mount();
    const text = container.textContent ?? "";
    expect(container.querySelector('[data-slot="tired-scan-error"]')).not.toBeNull();
    expect(text).toContain("Couldn\u2019t check all of them");
    expect(text).not.toContain("None of those are getting tired");
    expect(text).not.toContain("None getting tired");
    h.search.value = "source=studio";
  });
});

describe("source chips", () => {
  it("★choosing a source leaves the other chips' counts in place", async () => {
    h.listCreatives.mockResolvedValue({
      creatives: [],
      nextCursor: null,
      summary: { total: 1, inForce: 3, running: 0, retired: 0, bySource: { studio: 1, post: 4, peakhour: 2 }, inForceByPlatform: {}, approvedUnusable: 0, approvable: 0, awaitingReview: 0, changedSinceApproved: 0 },
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <CreativesView />
        </QueryClientProvider>,
      );
    });
    expect(h.listCreatives.mock.calls[0]![0]).toMatchObject({ source: "studio" });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const group = container.querySelector('[role="group"][aria-label="Where it came from"]')!;
    const chips = [...group.querySelectorAll("button")].map((b) => [b.textContent, b.getAttribute("aria-pressed")]);
    expect(chips.map(([t]) => (t ?? "").replace(/\D+/g, "")).sort()).toEqual(["1", "2", "4"]);
    expect(chips.filter(([, p]) => p === "true")).toHaveLength(1);
  });
});
