// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** The card unmounts while the lists are refreshing after Approve: the gone case is decided after the refresh, and handled once. */
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn(), post: vi.fn() }));
vi.mock("sonner", () => ({ toast: h }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { post: h.post, get: vi.fn() }, newActionKey: () => ({}) };
});
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, isAuthenticated: true }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m1", path: (p: string) => p }) }));

const { useComposeApprove } = await import("./use-commerce-offers");

describe("approve settled after the card unmounted during the refresh", () => {
  it("the toast fires once, after the refresh", async () => {
    h.post.mockResolvedValue({ approved: true, charged: true, peaks: 15, start: { approved: true, liveState: "setting_up" } });
    const qc = new QueryClient();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    vi.spyOn(qc, "invalidateQueries").mockImplementation(() => gate as never);
    let mutate!: (v: { sessionId: string; quoteToken: string | null; seenConflictIds: string[] }) => void;
    function Probe() {
      const m = useComposeApprove().mutate;
      useEffect(() => {
        mutate = m;
      }, [m]);
      return null;
    }
    const el = document.createElement("div");
    const root = createRoot(el);
    await act(async () => { root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>); });
    await act(async () => { mutate({ sessionId: "s1", quoteToken: "t", seenConflictIds: [] }); await new Promise((r) => setTimeout(r, 20)); });
    // the answer is in and the refresh is running: the card goes now
    expect(h.success).not.toHaveBeenCalled();
    await act(async () => { root.unmount(); });
    await act(async () => { release(); await new Promise((r) => setTimeout(r, 20)); });
    expect(h.success).toHaveBeenCalledTimes(1);
    expect(h.success).toHaveBeenCalledWith("Offer approved. 15 Peaks used. Setting up in Shopify… Check Offers › Running to see where it stands.");
  });
  it("a card that kept its own callbacks is not told again by the hook", async () => {
    h.success.mockClear();
    h.post.mockResolvedValue({ approved: true, charged: true, peaks: 15, start: { approved: true, liveState: "setting_up" } });
    const qc = new QueryClient();
    vi.spyOn(qc, "invalidateQueries").mockResolvedValue(undefined as never);
    let mutate!: (v: { sessionId: string; quoteToken: string | null; seenConflictIds: string[] }, o?: { onSuccess?: () => void }) => void;
    function Probe() {
      const m = useComposeApprove().mutate;
      useEffect(() => {
        mutate = m;
      }, [m]);
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => { root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>); });
    const own = vi.fn();
    await act(async () => { mutate({ sessionId: "s2", quoteToken: "t", seenConflictIds: [] }, { onSuccess: own }); await new Promise((r) => setTimeout(r, 50)); });
    expect(own).toHaveBeenCalled();
    expect(h.success).not.toHaveBeenCalled();
    await act(async () => { root.unmount(); });
  });
  it("press 1 refused, press 2 starting inside the timer window: no duplicate toast and no abandon", async () => {
    h.success.mockClear();
    h.error.mockClear();
    const { ApiError } = await import("@/lib/api");
    h.post.mockRejectedValueOnce(new ApiError("QUOTE_NOT_HONOURED", "Price moved.", 409));
    h.post.mockResolvedValueOnce({ approved: true, charged: true, peaks: 15, start: { approved: true, liveState: "live" } });
    const qc = new QueryClient();
    vi.spyOn(qc, "invalidateQueries").mockResolvedValue(undefined as never);
    let mutate!: (v: { sessionId: string; quoteToken: string | null; seenConflictIds: string[] }, o?: { onSuccess?: () => void; onError?: () => void }) => void;
    function Probe() {
      const m = useComposeApprove().mutate;
      useEffect(() => {
        mutate = m;
      }, [m]);
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => { root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>); });
    const e1 = vi.fn();
    const s2 = vi.fn();
    await act(async () => {
      mutate({ sessionId: "s1", quoteToken: "t", seenConflictIds: [] }, { onError: e1 });
      await new Promise((r) => setTimeout(r, 0));
      mutate({ sessionId: "s1", quoteToken: "t", seenConflictIds: [] }, { onSuccess: s2 });
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(e1).toHaveBeenCalled();
    expect(s2).toHaveBeenCalled();
    expect(h.success).not.toHaveBeenCalled();
    expect(h.error).not.toHaveBeenCalled();
    await act(async () => { root.unmount(); });
  });
});
