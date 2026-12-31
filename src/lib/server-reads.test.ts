// The server reads behind the public pages (2026-12-31 audit): a failed read is
// never cached and is retried after FAILURE_HOLD_MS, a slow one is given up, a good
// one is cached as before, and a CMS read that fails is never a missing page.
import { createRequire } from "node:module";
import path from "node:path";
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

const cms = [
  {
    name: "getMarketingPage",
    read: async () => (await import("./marketing-pages")).getMarketingPage("guides/x", "en", "site.test"),
    good: { slug: "guides/x" },
  },
  {
    name: "getMarketingSitemapEntries",
    read: async () => (await import("./marketing-pages")).getMarketingSitemapEntries(),
    good: { pages: [{ slug: "guides/x", locale: "en" }] },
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

/** Start a read against an api that never answers, and check when it gives up. */
async function givesUpAt(limit: number, read: () => Promise<unknown>) {
  let calls = 0;
  vi.stubGlobal("fetch", vi.fn((u: string, i?: RequestInit) => (calls++, hung(u, i))));
  await import("./pricing"); // load the modules on real timers
  await import("./peaks");
  await import("./catalog");
  await import("./marketing-pages");
  vi.useFakeTimers();
  let settled: { value?: unknown; error?: unknown } | undefined;
  void read().then(
    (value) => (settled = { value }),
    (error) => (settled = { error }),
  );
  await vi.waitFor(() => expect(calls).toBe(1));
  await vi.advanceTimersByTimeAsync(limit - 1_000);
  expect(settled).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1_000);
  return settled!;
}

describe.each(cached)("$name", ({ read, url, good }) => {
  const answers = async () => json({ ok: true, data: good });

  it.each(failures)("returns null on %s, holds 20 s, then reads again", async (_label, fail) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const fetchMock = vi.fn().mockImplementationOnce(fail).mockImplementation(answers);
    vi.stubGlobal("fetch", fetchMock);
    await expect(read()).resolves.toBeNull();
    vi.advanceTimersByTime(19_999);
    await expect(read()).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await expect(read()).resolves.toEqual(good);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps a good response", async () => {
    const fetchMock = vi.fn(answers);
    vi.stubGlobal("fetch", fetchMock);
    await read();
    await expect(read()).resolves.toEqual(good);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(url, expect.anything());
  });

  it("gives up after 5 s and answers null", async () => {
    await expect(givesUpAt(5_000, read)).resolves.toEqual({ value: null });
  });

  it("two reads in one request make one call (the real React cache)", async () => {
    // React's server build, where cache() is real; `dispatcher` stands in for the renderer's per-request one.
    const react = createRequire(import.meta.url)(path.resolve("node_modules/react/cjs/react.react-server.development.js"));
    const perRequest = new Map<unknown, unknown>();
    react.__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE.A = {
      getCacheForType: (make: () => unknown) => perRequest.get(make) ?? perRequest.set(make, make()).get(make),
    };
    vi.doMock("react", () => react);
    // Fails, so neither the data cache nor the hold can be what shares it.
    const fetchMock = vi.fn(async () => json({ ok: false }, 503));
    vi.stubGlobal("fetch", fetchMock);
    await Promise.all([read(), read()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("failure hold", () => {
  it("a success clears it, and a late failure after a success starts none", async () => {
    const { holdAfterFailure } = await import("./failure-hold");
    const read = holdAfterFailure();
    const down = async () => Promise.reject(new Error("down"));
    let fail!: (e: Error) => void;
    const slow = read("IN", () => new Promise<string>((_r, reject) => (fail = reject)));
    await expect(read("IN", async () => "ok")).resolves.toBe("ok");
    fail(new Error("late"));
    await expect(slow).resolves.toBeNull();
    await expect(read("IN", async () => "still read")).resolves.toBe("still read");
    await expect(read("IN", down)).resolves.toBeNull();
    await expect(read("US", async () => "other key")).resolves.toBe("other key");
  });
});

describe.each(cms)("$name", ({ read, good }) => {
  it.each(failures)("throws on %s, and reads again next time", async (_label, fail) => {
    const fetchMock = vi.fn().mockImplementationOnce(fail).mockImplementation(async () => json({ ok: true, data: good }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(read()).rejects.toThrow();
    await expect(read()).resolves.toBeTruthy();
  });

  it("waits 15 s, then throws", async () => {
    await expect(givesUpAt(15_000, read)).resolves.toMatchObject({ error: { name: "TimeoutError" } });
  });
});

describe("a CMS page the api does not have", () => {
  it("is null on its 404 (the only case that renders not-found)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ ok: false }, 404)));
    const { getMarketingPage } = await import("./marketing-pages");
    await expect(getMarketingPage("guides/gone", "en", "site.test")).resolves.toBeNull();
  });
});

describe("sitemaps while the CMS read fails", () => {
  it("cms.xml throws (a 5xx), and the index still lists every sitemap", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("COMING_SOON", "false");
    vi.stubGlobal("fetch", vi.fn(async () => json({ ok: false }, 503)));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { GET } = await import("@/app/sitemaps/[name]/route");
    await expect(GET(new Request("http://x"), { params: Promise.resolve({ name: "cms.xml" }) })).rejects.toThrow("503");
    const { sitemapIndexNames } = await import("./seo/sitemap");
    await expect(sitemapIndexNames()).resolves.toEqual(["core", "shopify", "features", "integrations", "cms"]);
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
