// @vitest-environment jsdom
/**
 * The "Where it came from" chips keep their counts while one source is chosen: the api's `bySource` follows the channel only, never the source,
 * so choosing Studio does not blank or zero the other two.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ listCreatives: vi.fn(), search: { value: "source=studio" } }));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/dashboard/growth/campaigns/creatives", useSearchParams: () => new URLSearchParams(h.search.value) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }), useOptionalAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: "owner" }] }) }));
vi.mock("@/hooks/use-creative-insights", () => ({ useCreativeInsights: () => ({ items: {}, isPending: false, isError: false }) }));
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
  act(() => root.unmount());
  container.remove();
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
