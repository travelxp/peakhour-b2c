// The server reads behind the public pages (2026-12-31 audit): a failed read is
// never cached and is retried after FAILURE_HOLD_MS, a slow one is given up, a good
// one is cached as before, and a CMS read that fails is never a missing page.
import { createRequire } from "node:module";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Stand-in for unstable_cache honouring its contract: a RESOLVED value is kept
 *  per key parts and arguments (null included), a thrown one never is. `shared`
 *  is the data cache every instance sees. */
let shared = new Map<string, unknown>();
function fakeNext() {
  shared = new Map();
  vi.doMock("next/cache", () => ({
    unstable_cache: (fn: (...a: string[]) => Promise<unknown>, parts: string[]) => async (...args: string[]) => {
      const key = JSON.stringify([parts, args]);
      if (!shared.has(key)) shared.set(key, await fn(...args));
      return shared.get(key);
    },
  }));
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A fetch that never answers; it ends only when the caller's signal aborts. */
const hung = (_url: string, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });

type Failure = [string, () => Promise<Response>];
/** The API is unreachable or broken: it is then left alone for FAILURE_HOLD_MS. */
const outages: Failure[] = [
  ["a 503", async () => json({ ok: false }, 503)],
  ["a 500", async () => json({ ok: false }, 500)],
  ["a network error", async () => Promise.reject(new TypeError("fetch failed"))],
];
/** A failed read that says nothing about the next one: no hold. */
const oneOffs: Failure[] = [
  ["ok:false", async () => json({ ok: false })],
  ["a 429", async () => json({ ok: false }, 429)],
  ["a timeout", async () => Promise.reject(new DOMException("timed out", "TimeoutError"))],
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

  it.each(outages)("returns null on %s, holds 20 s, then reads again", async (_label, fail) => {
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

  it.each(oneOffs)("returns null on %s and reads again next time", async (_label, fail) => {
    const fetchMock = vi.fn().mockImplementationOnce(fail).mockImplementation(answers);
    vi.stubGlobal("fetch", fetchMock);
    await expect(read()).resolves.toBeNull();
    await expect(read()).resolves.toEqual(good);
  });

  it("serves a value another instance cached, even while holding", async () => {
    const fetchMock = vi.fn(async () => json({ ok: false }, 503));
    vi.stubGlobal("fetch", fetchMock);
    await expect(read()).resolves.toBeNull();
    const [parts, args] = url.includes("catalog")
      ? [["platform-catalog"], []]
      : [[url.includes("pricing") ? "platform-pricing" : "platform-peaks"], ["IN"]];
    shared.set(JSON.stringify([parts, args]), good);
    await expect(read()).resolves.toEqual(good);
    expect(fetchMock).toHaveBeenCalledTimes(1);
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
    const { createFailureHold } = await import("./failure-hold");
    const guard = createFailureHold();
    const down = async () => Promise.reject(new TypeError("down"));
    let fail!: (e: Error) => void;
    const slow = guard(["IN"], () => new Promise<string>((_r, reject) => (fail = reject)));
    await expect(guard(["IN"], async () => "ok")).resolves.toBe("ok");
    fail(new TypeError("late"));
    await expect(slow).rejects.toThrow("late");
    await expect(guard(["IN"], async () => "still read")).resolves.toBe("still read");
    await expect(guard(["IN"], down)).rejects.toThrow("down");
    await expect(guard(["IN"], async () => "no")).rejects.toThrow("held");
    await expect(guard(["US"], async () => "other key")).resolves.toBe("other key");
  });
});

const page = (slug: string) => async () => (await import("./marketing-pages")).getMarketingPage(slug, "en", "site.test");

describe.each(cms)("$name", ({ read, good }) => {
  const answers = async () => json({ ok: true, data: good });

  it.each(outages)("throws on %s and, while held, throws at once", async (_label, fail) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const fetchMock = vi.fn().mockImplementationOnce(fail).mockImplementation(answers);
    vi.stubGlobal("fetch", fetchMock);
    await expect(read()).rejects.toThrow();
    await expect(read()).rejects.toThrow("held");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20_000);
    await expect(read()).resolves.toBeTruthy();
  });

  it.each([...oneOffs, ["a 403", async () => json({ ok: false }, 403)] as Failure, ["a 408", async () => json({ ok: false }, 408)] as Failure])(
    "throws on %s and reads again next time",
    async (_label, fail) => {
      const fetchMock = vi.fn().mockImplementationOnce(fail).mockImplementation(answers);
      vi.stubGlobal("fetch", fetchMock);
      await expect(read()).rejects.toThrow();
      await expect(read()).resolves.toBeTruthy();
    },
  );

  it("waits 15 s, then throws", async () => {
    await expect(givesUpAt(15_000, read)).resolves.toMatchObject({ error: { name: "TimeoutError" } });
  });
});

describe("a CMS page read", () => {
  it.each([400, 404, 410, 414])("is null on the api's %s (renders not-found), and is asked again", async (status) => {
    const fetchMock = vi.fn(async () => json({ ok: false }, status));
    vi.stubGlobal("fetch", fetchMock);
    await expect(page("guides/gone")()).resolves.toBeNull();
    await expect(page("guides/gone")()).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each(["wp-login.php", ".env", "guides/x.json", "a", "x".repeat(161), "Guides/X", "a//b", "a-/b", "a b", "%2e%2e"])(
    "does not ask the api about %j",
    async (slug) => {
      const fetchMock = vi.fn(async () => json({ ok: false }, 503));
      vi.stubGlobal("fetch", fetchMock);
      await expect(page(slug)()).resolves.toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each(["ab", "for/fashion-apparel/owner-1", "x".repeat(160)])("asks about the slug %j", async (slug) => {
    const fetchMock = vi.fn(async () => json({ ok: true, data: { slug } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(page(slug)()).resolves.toEqual({ slug });
  });

  it("an unreachable api holds every page not already cached", async () => {
    const fetchMock = vi.fn(async (u: string) => (u.includes("guides/kept") ? json({ ok: true, data: { slug: "guides/kept" } }) : json({ ok: false }, 503)));
    vi.stubGlobal("fetch", fetchMock);
    await page("guides/kept")();
    await expect(page("guides/one")()).rejects.toThrow("503");
    await expect(page("guides/two")()).rejects.toThrow("held");
    await expect(page("guides/kept")()).resolves.toEqual({ slug: "guides/kept" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("one page's 500 holds that page; a second page's holds them all", async () => {
    const fetchMock = vi.fn(async () => json({ ok: false }, 500));
    vi.stubGlobal("fetch", fetchMock);
    await expect(page("guides/one")()).rejects.toThrow("500");
    await expect(page("guides/one")()).rejects.toThrow("held");
    await expect(page("guides/two")()).rejects.toThrow("500");
    await expect(page("guides/three")()).rejects.toThrow("held");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("the sitemap read treats a 4xx as a failure, not an empty list", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ ok: false }, 404)));
    const { getMarketingSitemapEntries } = await import("./marketing-pages");
    await expect(getMarketingSitemapEntries()).rejects.toThrow("404");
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
