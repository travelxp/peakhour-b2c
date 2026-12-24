/** ★ A `sent` test must turn into Delivered or Failed on screen: the status is refetched every 5 s while the NEW test is still sent or not found, at most 2 minutes, only while visible (review 2026-12-24). Real react-query, fake timers. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/react-query";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m", store: {}, path: (p: string) => p }) }));
const { pollCartTest } = await import("@/hooks/use-wa-marketing");

const KEY = ["wa-marketing", "overview", "o"];
const sentAt = "2026-12-24T10:00:00.000Z";
let qc: QueryClient;
let fetches: number;
let status: "sent" | "delivered";
let clock: number;
let unsub: () => void;
let failNext = false;
const read = async () => { fetches += 1; if (failNext) throw new Error("down"); return { recovery: { test: { lastAt: sentAt, status, phoneMask: "•••1" } } } as never; };
beforeEach(() => {
  vi.useFakeTimers();
  qc = new QueryClient();
  fetches = 0;
  failNext = false;
  status = "sent";
  clock = 0;
  unsub = new QueryObserver(qc, { queryKey: ["wa-marketing", "overview", "o"], queryFn: read, staleTime: Infinity }).subscribe(() => {});
});
afterEach(() => { unsub(); vi.useRealTimers(); });
const tick = async (ms: number) => { clock += ms; await vi.advanceTimersByTimeAsync(ms); };

describe("pollCartTest", () => {
  it("refetches every 5 s while the new test is sent, and stops once it is delivered", async () => {
    await tick(0);
    const base = fetches;
    pollCartTest(qc, KEY, read, sentAt, () => clock, () => false);
    await tick(5000);
    await tick(5000);
    expect(fetches - base).toBe(2);
    status = "delivered";
    await tick(5000); // this refetch brings "delivered"
    await tick(5000); // the next tick sees it settled and stops
    const settled = fetches;
    await tick(30_000);
    expect(fetches).toBe(settled);
  });
  it("gives up after 2 minutes", async () => {
    await tick(0);
    pollCartTest(qc, KEY, read, sentAt, () => clock, () => false);
    await tick(125_000);
    const after = fetches;
    await tick(30_000);
    expect(fetches).toBe(after);
  });
  it("does not refetch while the page is hidden", async () => {
    await tick(0);
    const base = fetches;
    pollCartTest(qc, KEY, read, sentAt, () => clock, () => true);
    await tick(20_000);
    expect(fetches).toBe(base);
  });
  it("an older test in the status is not taken for the new one: it keeps polling", async () => {
    await tick(0);
    qc.setQueryData(["wa-marketing", "overview", "o"], { recovery: { test: { lastAt: "2026-12-24T09:00:00.000Z", status: "delivered", phoneMask: "•••1" } } });
    const base = fetches;
    pollCartTest(qc, KEY, read, sentAt, () => clock, () => false);
    await tick(5000);
    expect(fetches).toBeGreaterThan(base);
  });
  it("is quiet: a failed poll read leaves the query without an error and keeps its data (round 5)", async () => {
    await tick(0);
    pollCartTest(qc, KEY, read, sentAt, () => clock, () => false);
    failNext = true;
    await tick(5000);
    const st = qc.getQueryState(KEY)!;
    expect(st.status).toBe("success");
    expect(st.fetchStatus).toBe("idle");
    expect(qc.getQueryData(KEY)).toBeTruthy();
  });
  it("a good poll read is written into the query (write on success)", async () => {
    await tick(0);
    status = "delivered";
    pollCartTest(qc, KEY, read, sentAt, () => clock, () => false);
    await tick(5000);
    expect((qc.getQueryData(KEY) as { recovery: { test: { status: string } } }).recovery.test.status).toBe("delivered");
  });
  it("reads and writes only the active store's key, never another store's (round 5)", async () => {
    await tick(0);
    const OTHER = ["wa-marketing", "overview", "o", "b", "other-store"];
    qc.setQueryData(OTHER, { recovery: { test: { lastAt: sentAt, status: "delivered", phoneMask: "•••9" } } });
    pollCartTest(qc, KEY, read, sentAt, () => clock, () => false);
    await tick(5000);
    // the other store's settled test must not stop this store's poll, and is left alone
    expect(fetches).toBeGreaterThan(1);
    expect((qc.getQueryData(OTHER) as { recovery: { test: { phoneMask: string } } }).recovery.test.phoneMask).toBe("•••9");
  });
});
