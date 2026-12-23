// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, isAuthenticated: true }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m1", path: (p: string) => p }) }));
vi.mock("@/lib/api", () => ({ api: { post: vi.fn(async () => ({ status: "approved" })), get: vi.fn() }, ApiError: class extends Error {} }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/show-toast", () => ({ showToast: vi.fn() }));

const { useApproveAction } = await import("./use-commerce-actions");
const { REPLENISHER_KEY } = await import("./use-commerce-replenisher");

describe("deciding a proposal refreshes the restock plan", () => {
  it("invalidates the replenisher query, so the Stock page's In Needs you pill does not go stale", async () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    let mutate: ((id: string) => void) | undefined;
    function Probe() {
      mutate = useApproveAction().mutate;
      return null;
    }
    const el = document.createElement("div");
    const root = createRoot(el);
    await act(async () => root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>));
    await act(async () => { mutate?.("a1"); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(spy.mock.calls.map((c) => (c[0] as { queryKey: unknown[] }).queryKey[0])).toContain(REPLENISHER_KEY);
    act(() => root.unmount());
  });
});
