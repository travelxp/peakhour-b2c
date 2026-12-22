// @vitest-environment jsdom
/** The status control follows the server's answer: Mark done stays pending until its re-reads have landed. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/lib/api", () => ({ api: { post: vi.fn(async () => ({ done: true, resumed: false })), get: vi.fn() }, API_BASE_URL: "x" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));

const { useMarkDone } = await import("./use-wa-conversations");

let root: Root | null = null;
afterEach(() => act(() => root?.unmount()));

describe("useMarkDone", () => {
  it("stays pending until every invalidation has resolved", async () => {
    const qc = new QueryClient();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const spy = vi.spyOn(qc, "invalidateQueries").mockImplementation(() => gate);
    const box: { hook?: ReturnType<typeof useMarkDone> } = {};
    function Probe() {
      const h = useMarkDone();
      useEffect(() => {
        box.hook = h;
      });
      return null;
    }
    const host = document.createElement("div");
    root = createRoot(host);
    await act(async () => root!.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>));
    let done = false;
    await act(async () => {
      void box.hook!.mutateAsync({ threadId: "whatsapp:pn:1", done: true }).then(() => (done = true));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(spy).toHaveBeenCalledTimes(4);
    expect(done).toBe(false);
    expect(box.hook!.isPending).toBe(true);
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(done).toBe(true);
    expect(box.hook!.isPending).toBe(false);
  });
});
