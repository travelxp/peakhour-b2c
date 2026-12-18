// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const li = vi.hoisted(() => ({ feed: vi.fn() }));
const tt = vi.hoisted(() => ({ insights: vi.fn() }));
vi.mock("@/lib/api/meta-content", () => ({ metaContentApi: {} }));
vi.mock("@/lib/api/linkedin-content", () => ({ linkedInContentApi: li }));
vi.mock("@/lib/api/tiktok-content", () => ({ tiktokContentApi: tt }));
vi.mock("@/hooks/use-content-results", () => ({ useContentResults: () => ({ data: undefined, isError: false }), useFollowerSeries: () => ({ data: undefined }) }));

import { useContentNumbers, type ChannelNumbers } from "./use-content-numbers";

let host: HTMLDivElement;
let root: Root;
const sink = vi.fn<(rows: ChannelNumbers[]) => void>();
const win = (compare: boolean) => ({ window: "custom", compare, from: "2026-12-01", to: "2026-12-10", prevFrom: compare ? "2026-11-21" : null, prevTo: compare ? "2026-11-30" : null, label: "", compareLabel: "", days: 10 }) as never;
let channel: "linkedin" | "tiktok" = "linkedin";
let compare = true;
function Probe() {
  sink(useContentNumbers(win(compare), new Set([channel]) as never));
  return null;
}
async function rows(): Promise<ChannelNumbers[]> {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  return sink.mock.lastCall![0];
}
const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 1000;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  sink.mockClear();
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const post = (d: string) => ({ id: d, content: "", linkedInPostId: null, authorType: null, authorUrn: null, publishedAt: `${d}T08:00:00Z`, deletedFromLinkedIn: false, performance: { impressions: 10, likes: 1, comments: 0, shares: 0, clicks: 0 } });

describe("LinkedIn cut flags", () => {
  it("with the comparison off a cut feed is cut now but has no previous window to be cut", async () => {
    channel = "linkedin";
    compare = false;
    li.feed.mockResolvedValue({ posts: [post("2026-12-09"), post("2026-12-05")], nextCursor: "more" });
    const r = (await rows()).find((x) => x.key === "linkedin")!;
    expect(r.cut).toBe(true);
    expect(r.prevCut).toBeUndefined();
  });
  it("with the comparison on, a feed that stops inside the previous window is prevCut", async () => {
    channel = "linkedin";
    compare = true;
    li.feed.mockResolvedValue({ posts: [post("2026-12-09"), post("2026-11-25")], nextCursor: "more" });
    const r = (await rows()).find((x) => x.key === "linkedin")!;
    expect(r.prevCut).toBe(true);
    expect(r.prevViews).toBeNull();
  });
});

describe("TikTok cut flags", () => {
  const account = { followerCount: 1 };
  it("entries the api dropped count with hasMore for the current window too", async () => {
    channel = "tiktok";
    compare = false;
    tt.insights.mockResolvedValue({ missingScopes: [], account, videos: [{ id: "1", createTime: day("2026-12-05"), viewCount: 5 }], hasMore: false, dropped: 2 });
    const r = (await rows()).find((x) => x.key === "tiktok")!;
    expect(r.cut).toBe(true);
    tt.insights.mockResolvedValue({ missingScopes: [], account, videos: [{ id: "1", createTime: day("2026-12-05"), viewCount: 5 }], hasMore: false, dropped: 0 });
    act(() => root.unmount());
    root = createRoot(host);
    const r2 = (await rows()).find((x) => x.key === "tiktok")!;
    expect(r2.cut).toBeUndefined();
  });
});
