import { beforeEach, describe, expect, it, vi } from "vitest";

/** The api client keeps the last failed request (its message, request number and path) for "Report this", and only the final failure of a call. */
const h = vi.hoisted(() => ({ answers: [] as Array<{ status: number; body: unknown; raw?: string; throws?: boolean }> }));
vi.stubGlobal("fetch", async (url: string) => {
  if (String(url).includes("/v1/auth/csrf/token")) return new Response(JSON.stringify({ ok: true, data: { csrf_token: "t" } }), { status: 200 });
  const a = h.answers.shift() ?? { status: 200, body: { ok: true, data: {} } };
  if (a.throws) throw new TypeError("Failed to fetch");
  if (a.raw !== undefined) return new Response(a.raw, { status: a.status, headers: { "content-type": "text/html" } });
  return new Response(JSON.stringify(a.body), { status: a.status, headers: { "content-type": "application/json" } });
});
process.env.NEXT_PUBLIC_API_URL = "https://api.test";

const { api, ApiError } = await import("./api");
const { clearFailedRequests, lastFailedRequest } = await import("./last-error");

beforeEach(() => {
  clearFailedRequests();
  h.answers = [];
});

describe("a failed call is remembered for Report this", () => {
  it("keeps the message, the request number and the path", async () => {
    h.answers.push({ status: 502, body: { ok: false, error: { code: "UPSTREAM", message: "Shopify did not answer" }, meta: { request_id: "7f3a-21c9" } } });
    await expect(api.get("/v1/commerce/stock?x=1")).rejects.toBeInstanceOf(ApiError);
    expect(lastFailedRequest()).toMatchObject({ message: "Shopify did not answer", requestId: "7f3a-21c9", path: "/v1/commerce/stock", status: 502 });
  });
  it("a reply that is not JSON is remembered too", async () => {
    h.answers.push({ status: 502, body: null, raw: "<html>Bad gateway</html>" });
    await expect(api.get("/v1/commerce/stock")).rejects.toMatchObject({ code: "PARSE_ERROR" });
    expect(lastFailedRequest()).toMatchObject({ path: "/v1/commerce/stock", status: 502 });
  });
  it("a call that never reached the server is remembered, and the error is rethrown unchanged", async () => {
    h.answers.push({ status: 0, body: null, throws: true });
    await expect(api.get("/v1/commerce/stock")).rejects.toThrow("Failed to fetch");
    expect(lastFailedRequest()).toMatchObject({ path: "/v1/commerce/stock", status: 0 });
  });
  it("a call that succeeds leaves nothing behind", async () => {
    await api.get("/v1/commerce/stock");
    expect(lastFailedRequest()).toBeNull();
  });
  it("a failure of Support's own call is not offered as the thing to report", async () => {
    h.answers.push({ status: 500, body: { ok: false, error: { code: "X", message: "x" } } });
    await expect(api.get("/v1/feedback")).rejects.toBeInstanceOf(ApiError);
    expect(lastFailedRequest()).toBeNull();
  });
});
