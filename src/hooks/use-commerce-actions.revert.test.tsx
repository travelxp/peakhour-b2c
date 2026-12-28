// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ post: vi.fn(), showToast: vi.fn() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, isAuthenticated: true }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m1", path: (p: string) => p }) }));
vi.mock("@/lib/api", () => ({ api: { post: h.post, get: vi.fn() }, ApiError: class extends Error {} }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/show-toast", () => ({ showToast: h.showToast }));

const { useRevertAction } = await import("./use-commerce-actions");
const { REVERT_SUCCESS_TOAST } = await import("@/lib/commerce-action-status");

async function undo() {
  function Probe() {
    const { mutate } = useRevertAction();
    useEffect(() => { mutate("a1"); }, [mutate]);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<QueryClientProvider client={new QueryClient()}><Probe /></QueryClientProvider>));
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  act(() => root.unmount());
}

beforeEach(() => vi.clearAllMocks());

describe("what Undo says", () => {
  it("shows the api's own sentence when the merchant's price was kept, as a notice and never as an undo", async () => {
    const message = "This price was changed in your store after the markdown, so we left it as it is.";
    h.post.mockRejectedValue(Object.assign(new Error(message), { code: "PRICES_KEPT" }));
    await undo();
    expect(h.showToast).toHaveBeenCalledExactlyOnceWith({ kind: "warning", title: message });
  });

  it("is the usual confirmation on success, a discount kept live included", async () => {
    h.post.mockResolvedValue({ status: "reverted", discountKeptLive: true, note: "still live" });
    await undo();
    expect(h.showToast).toHaveBeenCalledExactlyOnceWith(REVERT_SUCCESS_TOAST);
  });
});
