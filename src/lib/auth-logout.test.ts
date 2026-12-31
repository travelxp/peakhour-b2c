/**
 * When sign-out counts as done (review of #1224). The api is a fake `fetch` at the real mounted paths.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => { process.env.NEXT_PUBLIC_API_URL = "http://api.test"; });

import { fetchWithOneRefresh } from "./activity-csv";
import { api as client, renewal } from "./api";
import { logout } from "./auth";
import { downloadConversationExport } from "./wa-conversation-export";

const json = (status: number, body: unknown) => () => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
const fail = (status: number, code: string) => json(status, { ok: false, error: { code, message: "no" } });
const unauthorised = fail(401, "UNAUTHORIZED");
const ok = json(200, { ok: true, data: {} });
const never = () => new Promise<Response>(() => {});
/** A request the test answers when it chooses. */
function later() {
  let send!: (res: () => Promise<Response>) => void;
  const answer = new Promise<Response>((done) => (send = (res) => void res().then(done)));
  return { take: () => answer, send };
}

let calls: string[] = [];
function api(out: () => Promise<Response>, other: () => Promise<Response> = unauthorised, refresh: () => Promise<Response> = ok) {
  vi.stubGlobal("fetch", vi.fn((input: string) => {
    const path = new URL(input).pathname;
    if (path === "/v1/auth/csrf/token") return json(200, { ok: true, data: { token: "t" } })();
    calls.push(path);
    if (path === "/v1/auth/logout") return out();
    if (path === "/v1/auth/refresh") return refresh();
    return other();
  }));
}
const outcome = () => logout().then(() => "signed out", () => "failed");

beforeEach(() => { calls = []; });
afterEach(() => { renewal.off = false; vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("sign-out", () => {
  it("is done when the api says so, with nothing else asked", async () => {
    api(json(200, { ok: true, data: {} }));
    await expect(outcome()).resolves.toBe("signed out");
    expect(calls).toEqual(["/v1/auth/logout"]);
  });

  it.each([
    ["a 401, which its logout never sends", unauthorised],
    ["a 401 page from something in front of it", () => Promise.resolve(new Response("<html>Sign in</html>", { status: 401 }))],
    ["a 403", fail(403, "X")],
    ["a 500", fail(500, "X")],
    ["a network error", () => Promise.reject(new TypeError("fetch failed"))],
  ])("has failed on %s, and asks nothing else", async (_name, out) => {
    api(out);
    await expect(outcome()).resolves.toBe("failed");
    expect(calls).toEqual(["/v1/auth/logout"]);
  });

  // Review of #1224: a renewal answered after the api cleared the cookies sets a live session again.
  it("renews no session while it is out, and renews as before once it has settled", async () => {
    const out = later();
    api(out.take);
    const done = outcome();
    await vi.waitFor(() => expect(calls).toEqual(["/v1/auth/logout"]));
    await expect(client.get("/v1/plans")).rejects.toMatchObject({ code: "REFRESH_UNAVAILABLE", status: 0 });
    expect(calls).toEqual(["/v1/auth/logout", "/v1/plans"]);
    out.send(fail(500, "X"));
    await done;
    calls = [];
    await expect(client.get("/v1/plans")).rejects.toMatchObject({ status: 401 });
    expect(calls).toEqual(["/v1/plans", "/v1/auth/refresh", "/v1/plans"]);
  });

  it("waits for a renewal already out before it asks to sign out", async () => {
    const renewing = later();
    api(ok, unauthorised, renewing.take);
    const read = client.get("/v1/plans").catch(() => undefined);
    await vi.waitFor(() => expect(calls).toEqual(["/v1/plans", "/v1/auth/refresh"]));
    const done = outcome();
    await new Promise((r) => setTimeout(r, 30));
    expect(calls).not.toContain("/v1/auth/logout");
    renewing.send(ok);
    await expect(done).resolves.toBe("signed out");
    expect(calls).toContain("/v1/auth/logout");
    await read;
  });

  it("the two downloads that renew by hand do not while it is out", async () => {
    api(ok);
    renewal.off = true;
    await fetchWithOneRefresh(fetch, "http://api.test", "/v1/activity.csv");
    await downloadConversationExport("/v1/export");
    expect(calls).toEqual(["/v1/activity.csv", "/v1/export"]);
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

  // Last: it resets the module registry.
  it("has failed when its code cannot be loaded", async () => {
    vi.resetModules();
    vi.doMock("./sign-out", () => { throw new Error("chunk"); });
    const { logout: fresh } = await import("./auth");
    await expect(fresh()).rejects.toThrow();
    vi.doUnmock("./sign-out");
  });
});
