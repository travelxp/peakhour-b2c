// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/lib/api", () => ({ api: { post: vi.fn(async () => ({})), get: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "org1" }, isAuthenticated: true }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m1", path: (p: string) => p }) }));

const { useDecideRecommendation } = await import("./use-commerce-recommendations");
const { ACTIONS_KEY } = await import("./use-commerce-actions");

describe("useDecideRecommendation", () => {
  afterEach(() => vi.restoreAllMocks());
  it("refreshes Ready to ship when a decision settles (an approved offer writes an action)", async () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const got = vi.fn<(m: ReturnType<typeof useDecideRecommendation>["mutateAsync"]) => void>();
    function Probe() { const { mutateAsync } = useDecideRecommendation(); got(mutateAsync); return null; }
    const root = createRoot(document.createElement("div"));
    act(() => root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>));
    await act(async () => { await got.mock.calls.at(-1)![0]({ id: "r1", decision: "approve" }); });
    expect(spy.mock.calls.map((c) => c[0]?.queryKey)).toContainEqual([ACTIONS_KEY, "org1"]);
    act(() => root.unmount());
  });
});
