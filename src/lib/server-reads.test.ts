// The four server reads behind the public pages (2026-12-31 audit): a failed read
// is not cached, a slow one is given up after SERVER_READ_TIMEOUT_MS, and a good
// one is cached as before.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Stand-in for unstable_cache honouring its contract: a RESOLVED value is kept
 *  per arguments (null included), a thrown one never is. */
function fakeNext() {
  vi.doMock("next/cache", () => ({
    unstable_cache: (fn: (...a: string[]) => Promise<unknown>) => {
      const kept = new Map<string, unknown>();
      return async (...args: string[]) => {
        const key = JSON.stringify(args);
        if (!kept.has(key)) kept.set(key, await fn(...args));
        return kept.get(key);
      };
    },
  }));
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A fetch that never answers; it ends only when the caller's signal aborts. */
const hung = (_url: string, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });

const failures: Array<[string, () => Promise<Response>]> = [
  ["a 503", async () => json({ ok: false }, 503)],
  ["ok:false", async () => json({ ok: false })],
  ["a network error", async () => Promise.reject(new TypeError("fetch failed"))],
];

const cached = [
  {
    name: "getPricing",
    read: async () => (await import("./pricing")).getPricing("IN"),
    url: "https://api.test/v1/platform/pricing?country=IN",
    good: { country: "IN", products: [] },
  },
  {
    name: "getPeaks",
    read: async () => (await import("./peaks")).getPeaks("IN"),
    url: "https://api.test/v1/platform/peaks?country=IN",
    good: { country: "IN", packs: [] },
  },
  {
    name: "getPublicCatalog",
    read: async () => (await import("./catalog")).getPublicCatalog(),
    url: "https://api.test/v1/platform/catalog",
    good: { integrations: [], platform: { stage: "live", signupMode: "open" } },
  },
];

const uncached = [
  {
    name: "getMarketingPage",
    read: async () => (await import("./marketing-pages")).getMarketingPage("guides/x", "en", "site.test"),
    fallback: null as unknown,
  },
  {
    name: "getMarketingSitemapEntries",
    read: async () => (await import("./marketing-pages")).getMarketingSitemapEntries(),
    fallback: [] as unknown,
  },
];

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.test");
  fakeNext();
  // AbortSignal.timeout runs on a timer the fake clock cannot move; this one it can.
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const c = new AbortController();
    setTimeout(() => c.abort(new DOMException("timed out", "TimeoutError")), ms);
    return c.signal;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.doUnmock("next/cache");
  vi.doUnmock("react");
});

describe.each(cached)("$name", ({ read, url, good }) => {
  it.each(failures)("returns null on %s and reads again next time", async (_label, fail) => {
    const fetchMock = vi.fn().mockImplementationOnce(fail).mockImplementation(async () => json({ ok: true, data: good }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(read()).resolves.toBeNull();
    await expect(read()).resolves.toEqual(good);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps a good response", async () => {
    const fetchMock = vi.fn(async () => json({ ok: true, data: good }));
    vi.stubGlobal("fetch", fetchMock);
    await read();
    await expect(read()).resolves.toEqual(good);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(url, expect.anything());
  });
});

describe.each([...cached.map((c) => ({ ...c, fallback: null as unknown })), ...uncached])("$name, hung api", ({ read, fallback }) => {
  it("answers with the fallback after 5 s, not before", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn((u: string, i?: RequestInit) => (calls++, hung(u, i))));
    await import("./pricing");
    await import("./peaks");
    await import("./catalog");
    await import("./marketing-pages");
    vi.useFakeTimers();
    let settled: { value: unknown } | undefined;
    void read().then((value) => (settled = { value }));
    await vi.waitFor(() => expect(calls).toBe(1));
    await vi.advanceTimersByTimeAsync(4_000);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(settled).toEqual({ value: fallback });
  });
});

describe("getMarketingPage within one request", () => {
  it("metadata and page share one read", async () => {
    // React's cache() only memoises on the server; this stands in for it.
    vi.doMock("react", () => ({
      cache: (fn: (...a: unknown[]) => unknown) => {
        const kept = new Map<string, unknown>();
        return (...args: unknown[]) => {
          const key = JSON.stringify(args);
          if (!kept.has(key)) kept.set(key, fn(...args));
          return kept.get(key);
        };
      },
    }));
    const fetchMock = vi.fn(async () => json({ ok: false }, 404));
    vi.stubGlobal("fetch", fetchMock);
    const { getMarketingPage } = await import("./marketing-pages");
    await Promise.all([getMarketingPage("guides/x", "en", "site.test"), getMarketingPage("guides/x", "en", "site.test")]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
