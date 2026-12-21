import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.NEXT_PUBLIC_API_URL = "https://api.test";

const { api } = await import("./api");
const { clearFailedRequests, lastFailedRequest } = await import("./last-error");

beforeEach(() => { clearFailedRequests(); vi.unstubAllGlobals(); });

describe("a request the caller cancelled is not a failed request", () => {
  it("records nothing when the signal aborts the fetch", async () => {
    vi.stubGlobal("fetch", vi.fn((_u: string, init: RequestInit) => new Promise((_r, rej) => init.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))))));
    const ctl = new AbortController();
    const p = api.request("/v1/audiences/sets/x", { method: "GET", signal: ctl.signal });
    ctl.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
    expect(lastFailedRequest()).toBeNull();
  });
  it("records nothing, and gives no PARSE_ERROR, when it aborts while the body arrives", async () => {
    const ctl = new AbortController();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => { ctl.abort(); throw new DOMException("aborted", "AbortError"); } }) as unknown as Response));
    await expect(api.request("/v1/audiences/sets/x", { method: "GET", signal: ctl.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(lastFailedRequest()).toBeNull();
  });
  it("still records a real network failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(api.get("/v1/audiences/sets/x")).rejects.toThrow();
    expect(lastFailedRequest()).not.toBeNull();
  });
});
