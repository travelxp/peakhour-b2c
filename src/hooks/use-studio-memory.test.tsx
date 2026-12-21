// @vitest-environment jsdom
/**
 * The Learned page's two reads: the lines and rules (no window), and the trends (their own query per window). A window the api refuses touches only the trends,
 * and picking another window does not reload the lines.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { MemoryTrends } from "@/lib/api/creative";

const h = vi.hoisted(() => ({ memory: vi.fn(), memoryLines: vi.fn() }));
vi.mock("@/lib/api/creative", async (orig) => ({ ...(await orig<typeof import("@/lib/api/creative")>()), creativeApi: { memory: h.memory, memoryLines: h.memoryLines } }));
const who = vi.hoisted(() => ({ org: "o1", business: "b1" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: who.org }, business: { _id: who.business } }) }));

const { useMemory, useMemoryTrends } = await import("./use-studio-memory");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const trendsFor = (posts: number): MemoryTrends => ({ approvedPosts: posts, enough: true, needs: 10, comparable: true, firstMonth: null, now: null, lines: [], basis: "window" });
const read = (trends: MemoryTrends) => ({ lines: [{ id: "l1" }], rules: [], note: "", totalLines: 1, trends, pooledOptIn: false, learnFromHearts: true, finalsAsExamples: true });

let root: Root;
let host: HTMLElement;
const seen: { lines?: unknown; trends?: unknown; trendsError?: boolean; stale?: boolean } = {};

function Probe({ from, to }: { from: string; to: string }) {
  const lines = useMemory();
  const trends = useMemoryTrends({ from, to });
  // an effect, not the render body: the lint rule on render purity refuses a write to a module value there
  useEffect(() => {
    seen.lines = lines.data?.pages[0]?.lines;
    seen.trends = trends.data;
    seen.trendsError = trends.isError;
    seen.stale = trends.isPlaceholderData;
  });
  return null;
}
const flush = async () => {
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
async function mount(qc: QueryClient, from: string, to: string) {
  host = document.createElement("div");
  root = createRoot(host);
  const el = (f: string, t: string) => (
    <QueryClientProvider client={qc}>
      <Probe from={f} to={t} />
    </QueryClientProvider>
  );
  await act(async () => root.render(el(from, to)));
  await flush();
  return async (f: string, t: string) => {
    await act(async () => root.render(el(f, t)));
    await flush();
  };
}
afterEach(() => {
  who.org = "o1";
  who.business = "b1";
  act(() => root.unmount());
  h.memory.mockReset();
  h.memoryLines.mockReset();
  for (const k of Object.keys(seen)) delete (seen as Record<string, unknown>)[k];
});

describe("the Learned page reads", () => {
  it("★a window the api refuses fails only the trends: the lines are still read and drawn", async () => {
    h.memory.mockImplementation(async (q?: { from?: string }) => {
      if (q?.from) throw new Error("A window is at most 366 days.");
      return read(trendsFor(3));
    });
    await mount(new QueryClient(), "2020-01-01", "2026-12-22");
    expect(seen.trendsError).toBe(true);
    expect(seen.trends).toBeUndefined();
    expect(seen.lines).toEqual([{ id: "l1" }]);
  });

  it("★picking another window reads only the trends: the lines are not read again, and the last window's tiles stay while the next loads", async () => {
    let release: (v: unknown) => void = () => {};
    h.memory.mockImplementation(async (q?: { from?: string }) => {
      if (!q?.from) return read(trendsFor(1));
      if (q?.from === "2026-11-01") return read(trendsFor(11));
      return new Promise((r) => (release = r));
    });
    const rerender = await mount(new QueryClient(), "2026-11-01", "2026-11-28");
    expect(h.memory.mock.calls.filter((c) => !c[0]?.from)).toHaveLength(1);
    expect((seen.trends as MemoryTrends).approvedPosts).toBe(11);
    await rerender("2026-10-01", "2026-10-28");
    // the next window is still loading: the previous tiles are kept, marked stale
    expect((seen.trends as MemoryTrends).approvedPosts).toBe(11);
    expect(seen.stale).toBe(true);
    expect(h.memory.mock.calls.filter((c) => !c[0]?.from)).toHaveLength(1);
    await act(async () => release(read(trendsFor(22))));
    await flush();
    expect((seen.trends as MemoryTrends).approvedPosts).toBe(22);
    expect(seen.stale).toBe(false);
    expect(h.memory.mock.calls.filter((c) => !c[0]?.from)).toHaveLength(1);
  });

  it("the trends ask for one line only", async () => {
    h.memory.mockResolvedValue(read(trendsFor(5)));
    await mount(new QueryClient(), "2026-11-01", "2026-11-28");
    expect(h.memory).toHaveBeenCalledWith({ from: "2026-11-01", to: "2026-11-28", limit: 1 });
  });

  it("★another business's tiles are never kept while this one's load: the placeholder is for the same org and business only", async () => {
    let release: (v: unknown) => void = () => {};
    h.memory.mockImplementation(async (q?: { from?: string }) => {
      if (!q?.from) return read(trendsFor(1));
      if (who.business === "b1") return read(trendsFor(11));
      return new Promise((r) => (release = r));
    });
    const qc = new QueryClient();
    const rerender = await mount(qc, "2026-11-01", "2026-11-28");
    expect((seen.trends as MemoryTrends).approvedPosts).toBe(11);
    who.business = "b2";
    await rerender("2026-11-01", "2026-11-28");
    expect(seen.trends).toBeUndefined();
    await act(async () => release(read(trendsFor(5))));
    await flush();
    expect((seen.trends as MemoryTrends).approvedPosts).toBe(5);
  });
});
