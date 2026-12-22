import { describe, expect, it, vi } from "vitest";
import { fetchWithOneRefresh } from "./activity-csv";

const res = (status: number) => new Response("x", { status });

describe("the CSV download renews a lapsed session once", () => {
  it("a 401 refreshes and asks again", async () => {
    const calls: string[] = [];
    const f = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.endsWith("/v1/auth/refresh")) return res(200);
      return res(calls.filter((c) => c.includes("csv")).length === 1 ? 401 : 200);
    });
    const out = await fetchWithOneRefresh(f as never, "https://api", "/v1/work-log/csv?days=28");
    expect(out.status).toBe(200);
    expect(calls).toEqual(["https://api/v1/work-log/csv?days=28", "https://api/v1/auth/refresh", "https://api/v1/work-log/csv?days=28"]);
  });
  it("a refused refresh leaves the 401, and nothing loops", async () => {
    const f = vi.fn(async (url: string) => (url.endsWith("/v1/auth/refresh") ? res(401) : res(401)));
    expect((await fetchWithOneRefresh(f as never, "", "/v1/work-log/csv")).status).toBe(401);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("a file that comes first time is not refreshed", async () => {
    const f = vi.fn(async () => res(200));
    await fetchWithOneRefresh(f as never, "", "/v1/work-log/csv");
    expect(f).toHaveBeenCalledTimes(1);
  });
});
