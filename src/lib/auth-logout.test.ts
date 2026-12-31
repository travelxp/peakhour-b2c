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
    api(fail(502, "X"), unauthorised, unauthorised); // the cookies are gone: the refresh /me's 401 sets off is refused too
    await expect(outcome()).resolves.toBe("signed out");
    expect(calls).toContain("/v1/auth/me");
  });

  it.each([
    ["/me cannot be read", fail(503, "X")],
    ["/me answers a 401 page", page401],
  ])("has failed when %s", async (_name, me) => {
    api(fail(500, "X"), me);
    // a refresh that the page's 401 sets off also fails to confirm anything
    await expect(outcome()).resolves.toBe("failed");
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
});
