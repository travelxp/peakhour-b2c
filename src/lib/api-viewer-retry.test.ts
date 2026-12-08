import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.NEXT_PUBLIC_API_URL = "https://api.test";

const { api, ApiError, isViewerRefusal } = await import("./api");

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const VIEWER = { ok: false, error: { code: "FORBIDDEN", message: "Viewers can't make changes. Ask an owner or admin for editor access." } };

let writes = 0;
let refreshes = 0;
function stub(write: () => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      if (input.endsWith("/v1/auth/csrf/token")) return json(200, { ok: true, data: { csrf_token: "t" } });
      if (input.endsWith("/v1/auth/refresh")) {
        refreshes++;
        return json(200, { ok: true, data: {} });
      }
      writes++;
      return write();
    }),
  );
}

beforeEach(() => {
  writes = 0;
  refreshes = 0;
  vi.unstubAllGlobals();
});

describe("a write refused with the viewer message renews the session once (FX-ROLES L3)", () => {
  it("a promoted member's first write succeeds on the replay with the renewed token", async () => {
    stub(() => (writes === 1 ? json(403, VIEWER) : json(200, { ok: true, data: { done: true } })));
    expect(await api.post("/v1/content/ideas", {})).toEqual({ done: true });
    expect(writes).toBe(2);
    expect(refreshes).toBe(1);
  });
  it("a member who really is a viewer gets the 403 back after exactly one renewal and one replay", async () => {
    stub(() => json(403, VIEWER));
    const err = (await api.post("/v1/content/ideas", {}).catch((e: unknown) => e)) as InstanceType<typeof ApiError>;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(403);
    expect(writes).toBe(2);
    expect(refreshes).toBe(1);
  });
  it("any other 403 is not renewed or replayed", async () => {
    stub(() => json(403, { ok: false, error: { code: "FORBIDDEN", message: "This action requires admin role" } }));
    await api.post("/v1/billing/cancel", {}).catch(() => undefined);
    expect(writes).toBe(1);
    expect(refreshes).toBe(0);
  });
  it("a read is never replayed", async () => {
    stub(() => json(403, VIEWER));
    await api.get("/v1/content/ideas").catch(() => undefined);
    expect(writes).toBe(1);
    expect(refreshes).toBe(0);
  });
  it("recognises the api's refusal by its opening words", () => {
    expect(isViewerRefusal("Viewers can't make changes. Ask an owner.")).toBe(true);
    expect(isViewerRefusal("Insufficient permissions")).toBe(false);
    expect(isViewerRefusal(undefined)).toBe(false);
  });
});
