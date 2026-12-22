// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const li = vi.hoisted(() => ({ feed: vi.fn(async () => ({ posts: [], nextCursor: null })) }));
const results = vi.hoisted(() => ({ calls: [] as boolean[] }));
const summary = vi.hoisted(() => ({ channels: [] as { key: string; health: string }[] }));
vi.mock("@/lib/api/meta-content", () => ({ metaContentApi: {} }));
vi.mock("@/lib/api/linkedin-content", () => ({ linkedInContentApi: li }));
vi.mock("@/lib/api/tiktok-content", () => ({ tiktokContentApi: {} }));
vi.mock("@/hooks/use-content-results", () => ({
  useContentResults: (_w: unknown, o: { enabled?: boolean }) => { results.calls.push(!!o.enabled); return { data: undefined, isError: false }; },
  useFollowerSeries: () => ({ data: undefined }),
}));
vi.mock("@/hooks/use-home-summary", () => ({ useHomeSummary: () => ({ data: { channels: summary.channels }, isError: false }) }));

import { useHomeViews } from "./use-content-views";

let host: HTMLDivElement;
let root: Root;
const sink = vi.fn<(r: ReturnType<typeof useHomeViews>) => void>();
let days = 28;
function Probe() {
  sink(useHomeViews(days, true, true));
  return null;
}
async function run() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return sink.mock.lastCall![0];
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  sink.mockClear();
  li.feed.mockClear();
  results.calls.length = 0;
  days = 28;
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("useHomeViews", () => {
  it("a newsletter-only business makes no channel reads and has no Post views tile", async () => {
    summary.channels = [{ key: "beehiiv", health: "healthy" }];
    const r = await run();
    expect(r.views).toBeNull();
    expect(r.resolved).toBe(true);
    expect(results.calls.every((on) => !on)).toBe(true);
    expect(li.feed).not.toHaveBeenCalled();
  });
  it("a one-day window has no complete day: no tile at all, and no LinkedIn read", async () => {
    summary.channels = [{ key: "linkedin", health: "healthy" }];
    days = 1;
    const r = await run();
    expect(r.views).toBeNull();
    expect(r.resolved).toBe(true);
    expect(li.feed).not.toHaveBeenCalled();
  });
  it("a LinkedIn business over 28 days has a tile", async () => {
    summary.channels = [{ key: "linkedin", health: "healthy" }];
    const r = await run();
    expect(r.views).not.toBeNull();
    expect(li.feed).toHaveBeenCalled();
  });
});
