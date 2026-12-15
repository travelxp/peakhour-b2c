// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

const meta = vi.hoisted(() => ({ pages: vi.fn(), instagramAccounts: vi.fn(), pageInsights: vi.fn(), igInsights: vi.fn() }));
vi.mock("@/lib/api/meta-content", () => ({ metaContentApi: meta }));
vi.mock("@/lib/api/linkedin-content", () => ({ linkedInContentApi: {} }));
vi.mock("@/lib/api/tiktok-content", () => ({ tiktokContentApi: {} }));
vi.mock("@/hooks/use-content-results", () => ({ useContentResults: () => ({ data: undefined, isError: false }), useFollowerSeries: () => ({ data: undefined }) }));

import { useContentNumbers, type ChannelNumbers } from "./use-content-numbers";

let host: HTMLDivElement;
let root: Root;
const sink = vi.fn<(rows: ChannelNumbers[]) => void>();
const win = { window: "28d", compare: false, from: "2026-11-01", to: "2026-11-28", prevFrom: null, prevTo: null, label: "", vs: "" } as never;
function Probe() {
  sink(useContentNumbers(win, new Set(["facebook", "instagram"] as const) as never));
  return null;
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("Content > Results numbers for an expired login", () => {
  it("a 409 NEEDS_REAUTH names the expired login; another failure stays a plain read error", async () => {
    meta.pages.mockRejectedValue(new ApiError("NEEDS_REAUTH", "x", 409));
    meta.instagramAccounts.mockRejectedValue(new ApiError("META_UNAVAILABLE", "x", 502));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => { root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>); });
    await act(async () => { await new Promise((r) => setTimeout(r, 2500)); });
    const fb = sink.mock.lastCall![0].find((r) => r.key === "facebook")!;
    const ig = sink.mock.lastCall![0].find((r) => r.key === "instagram")!;
    expect(fb.reauth).toBe(true);
    expect(fb.reason).toContain("Your Facebook login has expired");
    expect(ig.reauth).toBeUndefined();
    expect(ig.reason).toBe("Couldn't read Instagram numbers.");
  }, 10_000);
});
