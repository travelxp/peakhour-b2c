// @vitest-environment jsdom
/** The real `useWaOverview` is what polls (round 6): with a send waiting in the cache it reads again every 5 s, with none it does not. Real react-query, fake timers. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const calls = vi.hoisted(() => ({ n: 0 }));
vi.mock("@/lib/api", () => ({ api: { get: vi.fn(async () => { calls.n += 1; return { recovery: { test: { lastAt: "2026-12-24T10:00:00.000Z", status: "sent", phoneMask: "•" } } }; }), post: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: "o" }, business: { _id: "b" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m", store: { merchantId: "m" }, path: (p: string) => p }) }));
const { useWaOverview, testWaitKey } = await import("@/hooks/use-wa-marketing");

let host: HTMLDivElement;
let root: Root;
let qc: QueryClient;
function Probe() { useWaOverview(); return null; }
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-24T10:00:00.000Z"));
  calls.n = 0;
  qc = new QueryClient();
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); vi.useRealTimers(); });
const mount = async () => { await act(async () => root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>)); await act(async () => { await vi.advanceTimersByTimeAsync(0); }); };

describe("useWaOverview polling", () => {
  it("reads every 5 s while a send waits for its status in this store's cache", async () => {
    await mount();
    const base = calls.n;
    await act(async () => { qc.setQueryData(testWaitKey(["o", "b", "m"]), { sentAt: "2026-12-24T10:00:00.000Z", startedAt: Date.now() }); await qc.invalidateQueries({ queryKey: ["wa-marketing", "overview"] }); });
    const afterInvalidate = calls.n;
    expect(afterInvalidate).toBeGreaterThan(base);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(calls.n - afterInvalidate).toBe(2);
  });
  it("does not read again by itself with no send waiting", async () => {
    await mount();
    const base = calls.n;
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(calls.n).toBe(base);
  });
});
