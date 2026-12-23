// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ get: vi.fn(), biz: "b1" as string | undefined }));
vi.mock("@/lib/api", () => ({ api: { get: (...a: unknown[]) => h.get(...a) }, ApiError: class extends Error {} }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: h.biz ? { _id: h.biz } : undefined }) }));

const { useCampaignZone } = await import("./use-business-zone");

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 0 } } });
  const seen: Array<{ zone: string | undefined; status: string }> = [];
  function Probe() {
    const z = useCampaignZone();
    seen.push({ zone: z.zone, status: z.status });
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => { root.render(<QueryClientProvider client={client}><Probe /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return seen;
}

describe("useCampaignZone: never a stand-in zone", () => {
  it("★the business's zone when the api names one", async () => {
    h.get.mockReset().mockResolvedValue({ hoursTimeZone: "Asia/Tokyo", businessTimeZone: "Asia/Tokyo" });
    h.biz = "b1";
    expect((await mount()).at(-1)).toEqual({ zone: "Asia/Tokyo", status: "ready" });
  });
  it("★★a failed read is 'failed' with NO zone (never India time, UTC or the browser's)", async () => {
    h.get.mockReset().mockRejectedValue(new Error("down"));
    h.biz = "b1";
    const seen = await mount();
    expect(seen.at(-1)).toEqual({ zone: undefined, status: "failed" });
    expect(seen.every((s) => s.zone === undefined)).toBe(true);
  });
  it("★★a business with no zone is 'unset' with NO zone", async () => {
    h.get.mockReset().mockResolvedValue({ hoursTimeZone: null, businessTimeZone: null });
    h.biz = "b1";
    expect((await mount()).at(-1)).toEqual({ zone: undefined, status: "unset" });
  });
  it("no business yet is loading, with no zone", async () => {
    h.get.mockReset();
    h.biz = undefined;
    const seen = await mount();
    expect(seen.at(-1)).toEqual({ zone: undefined, status: "loading" });
    expect(h.get).not.toHaveBeenCalled();
  });
});
