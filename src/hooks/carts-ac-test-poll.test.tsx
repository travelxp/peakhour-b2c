// @vitest-environment jsdom
/**
 * ★ A `sent` test must turn into Delivered or Failed on screen (review 2026-12-24), and (round 6, 2026-12-25) it does so through react-query's OWN polling, not a module timer:
 * the overview query's `refetchInterval` asks `testPollInterval`, which says 5 s only while a confirmed send waits for its status in THIS store's cache, for at most 2 minutes.
 * Real react-query, fake timers. An unmounted page (no observer), another store's key, a settled test and a cancelled read all stop it by themselves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/react-query";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m", store: {}, path: (p: string) => p }) }));
const { testPollInterval, testWaitKey } = await import("@/hooks/use-wa-marketing");

const sentAt = "2026-12-24T10:00:00.000Z";
const SCOPE = ["o", "b", "m"] as const;
const KEY = ["wa-marketing", "overview", ...SCOPE];
let qc: QueryClient;
let fetches: number;
let status: "sent" | "delivered";
let failNext: boolean;
let unsub: (() => void) | null;
const body = () => ({ recovery: { test: { lastAt: sentAt, status, phoneMask: "•••1" } } }) as never;
const mount = (key: readonly unknown[] = KEY, scope: readonly unknown[] = SCOPE) => {
  const obs = new QueryObserver(qc, {
    queryKey: key,
    queryFn: async () => { fetches += 1; if (failNext) throw new Error("down"); return body(); },
    staleTime: Infinity,
    retry: false,
    refetchInterval: (q) => testPollInterval(qc, scope, q.state.data as never),
  });
  unsub = obs.subscribe(() => {});
};
const waitFor = (at = Date.now()) => qc.setQueryData(testWaitKey(SCOPE), { sentAt, startedAt: at });
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-24T10:00:00.000Z"));
  qc = new QueryClient();
  fetches = 0;
  status = "sent";
  failNext = false;
  unsub = null;
});
afterEach(() => { unsub?.(); vi.useRealTimers(); });

describe("test status polling by react-query", () => {
  it("does not poll with no send waiting", async () => {
    mount();
    await vi.advanceTimersByTimeAsync(0);
    const base = fetches;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetches).toBe(base);
  });
  it("polls every 5 s while the new test is sent, and stops once it is delivered", async () => {
    mount();
    await vi.advanceTimersByTimeAsync(0);
    waitFor();
    await qc.invalidateQueries({ queryKey: KEY });
    const base = fetches;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetches - base).toBe(2);
    status = "delivered";
    await vi.advanceTimersByTimeAsync(5000); // this read brings "delivered"
    await vi.advanceTimersByTimeAsync(5000);
    const settled = fetches;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetches).toBe(settled);
  });
  it("gives up after 2 minutes", async () => {
    mount();
    await vi.advanceTimersByTimeAsync(0);
    waitFor();
    await qc.invalidateQueries({ queryKey: KEY });
    await vi.advanceTimersByTimeAsync(125_000);
    const after = fetches;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetches).toBe(after);
  });
  it("an older test in the status is not taken for the new one: it keeps polling", async () => {
    mount();
    await vi.advanceTimersByTimeAsync(0);
    qc.setQueryData(KEY, { recovery: { test: { lastAt: "2026-12-24T09:00:00.000Z", status: "delivered", phoneMask: "•••1" } } });
    waitFor();
    await qc.invalidateQueries({ queryKey: KEY });
    status = "sent";
    const base = fetches;
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetches).toBeGreaterThan(base);
  });
  it("a page that is gone (no observer) polls nothing", async () => {
    mount();
    await vi.advanceTimersByTimeAsync(0);
    waitFor();
    unsub?.();
    unsub = null;
    const base = fetches;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetches).toBe(base);
  });
  it("another store's wait never makes this store's overview poll", async () => {
    mount(KEY, ["o", "b", "other"]);
    await vi.advanceTimersByTimeAsync(0);
    waitFor(); // the wait is under THIS store's key; the observer asks about another store's
    const base = fetches;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetches).toBe(base);
  });
  it("a failed poll read keeps the data (the page keeps what it shows) and does not blank anything", async () => {
    mount();
    await vi.advanceTimersByTimeAsync(0);
    waitFor();
    await qc.invalidateQueries({ queryKey: KEY });
    failNext = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(qc.getQueryData(KEY)).toBeTruthy();
    expect(qc.getQueryState(KEY)?.data).toBeTruthy();
  });
  it("an invalidation (a saved setting) cancels the poll's in-flight read instead of letting it land over the save", async () => {
    const rel: { fn: (() => void) | null } = { fn: null };
    let calls = 0;
    const obs = new QueryObserver(qc, { queryKey: KEY, queryFn: async ({ signal }) => { calls += 1; await new Promise<void>((r, rej) => { rel.fn = r; signal.addEventListener("abort", () => rej(new Error("aborted"))); }); return body(); }, staleTime: Infinity, retry: false });
    qc.setQueryData(KEY, body());
    unsub = obs.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    void qc.invalidateQueries({ queryKey: KEY }); // a poll read in flight
    await vi.advanceTimersByTimeAsync(0);
    const first = calls;
    void qc.invalidateQueries({ queryKey: KEY }); // the save
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(first + 1); // the second read replaced the first (cancelRefetch): the old one cannot land late
    rel.fn?.();
  });
});
