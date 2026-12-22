// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: vi.fn() } }));

async function run(status: number) {
  const { ApiError } = await import("@/lib/api");
  const { useRepurposedBatch } = await import("./use-repurposed-batch");
  h.get.mockReset();
  h.get.mockRejectedValue(new ApiError("X", "no", status));
  const client = new QueryClient({ defaultOptions: { queries: { retry: 3, retryDelay: 1 } } });
  function Probe() { useRepurposedBatch("b1"); return null; }
  const el = document.createElement("div");
  await act(async () => createRoot(el).render(<QueryClientProvider client={client}><Probe /></QueryClientProvider>));
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  return h.get.mock.calls.length;
}

describe("useRepurposedBatch retries", () => {
  it("asks once on a 404 or 403 (an answer, not a failure)", async () => {
    expect(await run(404)).toBe(1);
    expect(await run(403)).toBe(1);
  });
  it("still retries a 500 as the app default says", async () => {
    expect(await run(500)).toBeGreaterThan(1);
  });
});
