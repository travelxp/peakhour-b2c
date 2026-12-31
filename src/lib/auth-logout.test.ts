/**
 * When sign-out counts as done (review of #1224). The api is a fake `fetch` at the real mounted paths.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => { process.env.NEXT_PUBLIC_API_URL = "http://api.test"; });

import { logout } from "./auth";

const json = (status: number, body: unknown) => () => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
const fail = (status: number, code: string) => json(status, { ok: false, error: { code, message: "no" } });
const unauthorised = fail(401, "UNAUTHORIZED");
const person = json(200, { ok: true, data: { user: { _id: "u1" } } });
const page401 = () => Promise.resolve(new Response("<html>Sign in to Vercel</html>", { status: 401 }));
const never = () => new Promise<Response>(() => {});
const noRefresh = fail(401, "NO_REFRESH_TOKEN");

let calls: string[] = [];
function api(out: () => Promise<Response>, me: () => Promise<Response> = person, refresh = json(200, { ok: true, data: {} })) {
  vi.stubGlobal("fetch", vi.fn((input: string) => {
    const path = new URL(input).pathname;
    if (path === "/v1/auth/csrf/token") return json(200, { ok: true, data: { token: "t" } })();
    calls.push(path);
    if (path === "/v1/auth/logout") return out();
    if (path === "/v1/auth/me") return me();
    return refresh();
  }));
}
const outcome = () => logout().then(() => "signed out", () => "failed");

beforeEach(() => { calls = []; });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("sign-out", () => {
  it("is done when the api says so, with nothing else asked", async () => {
    api(json(200, { ok: true, data: {} }));
    await expect(outcome()).resolves.toBe("signed out");
    expect(calls).toEqual(["/v1/auth/logout"]);
  });

  it("is done on the api's own unauthorised answer, and renews no session to get there", async () => {
    api(unauthorised);
    await expect(outcome()).resolves.toBe("signed out");
    expect(calls).toEqual(["/v1/auth/logout"]);
  });

  it.each([
    ["a 401 page that is not the api's", page401],
    ["a 401 with another code", fail(401, "PROTECTED")],
    ["a 403", fail(403, "UNAUTHORIZED")],
    ["a 500", fail(500, "X")],
    ["a network error", () => Promise.reject(new TypeError("fetch failed"))],
  ])("has failed on %s while /me still names the person", async (_name, out) => {
    api(out);
    await expect(outcome()).resolves.toBe("failed");
    expect(calls).toEqual(["/v1/auth/logout", "/v1/auth/me"]);
  });

  it("is done after a lost answer when /me says signed out", async () => {
    api(fail(502, "X"), unauthorised, noRefresh); // the cookies are gone
    await expect(outcome()).resolves.toBe("signed out");
    expect(calls).toEqual(["/v1/auth/logout", "/v1/auth/me", "/v1/auth/refresh"]);
  });

  it("is done when the refresh token is the one the api calls invalid", async () => {
    api(fail(502, "X"), unauthorised, fail(401, "INVALID_REFRESH_TOKEN"));
    await expect(outcome()).resolves.toBe("signed out");
  });

  // An expired access token over a live refresh cookie answers /me like a signed-out visitor.
  it.each([
    ["the session can still be renewed", json(200, { ok: true, data: {} })],
    ["something in front of the api refuses the refresh", fail(403, "FORBIDDEN")],
    ["the refresh gets a 401 page", page401],
    ["the refresh gets a 401 that is not about the token", fail(401, "PROTECTED")],
    ["the refresh gets a 403 naming the token", fail(403, "NO_REFRESH_TOKEN")],
    ["the refresh cannot be reached", () => Promise.reject(new TypeError("fetch failed"))],
  ])("has failed when /me is refused but %s", async (_name, refresh) => {
    api(fail(500, "X"), unauthorised, refresh);
    await expect(outcome()).resolves.toBe("failed");
  });

  it.each([
    ["/me cannot be read", fail(503, "X")],
    ["/me answers a 401 page", page401],
    ["/me answers a 401 with another code", fail(401, "PROTECTED")],
  ])("has failed when %s, with no refresh asked", async (_name, me) => {
    api(fail(500, "X"), me, noRefresh);
    await expect(outcome()).resolves.toBe("failed");
    expect(calls).toEqual(["/v1/auth/logout", "/v1/auth/me"]);
  });

  it("aborts the request at the limit, so its late answer cannot sign the person out", async () => {
    vi.useFakeTimers();
    api(never);
    let signal!: AbortSignal;
    const inner = fetch;
    vi.stubGlobal("fetch", vi.fn((input: string, init?: RequestInit) => {
      if (new URL(input).pathname === "/v1/auth/logout") signal = init!.signal!;
      return inner(input, init);
    }));
    const done = outcome();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal.aborted).toBe(true);
    await expect(done).resolves.toBe("failed");
  });

  it("gives the request ten seconds, and /me ten more", async () => {
    vi.useFakeTimers();
    api(never, never);
    let result = "";
    void outcome().then((r) => (result = r));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(calls).toEqual(["/v1/auth/logout"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual(["/v1/auth/logout", "/v1/auth/me"]);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(result).toBe("");
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toBe("failed");
  });

  // Last: it resets the module registry.
  it("has failed when its code cannot be loaded", async () => {
    vi.resetModules();
    vi.doMock("./sign-out", () => { throw new Error("chunk"); });
    const { logout: fresh } = await import("./auth");
    await expect(fresh()).rejects.toThrow();
    vi.doUnmock("./sign-out");
  });
});
