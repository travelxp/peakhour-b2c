import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api", () => ({ api: { get: (...a: unknown[]) => get(...a) } }));

const { getHomeTiles, getNeedsYou, getSetupChecks, getWorkLog } = await import("./console-home");

beforeEach(() => get.mockReset().mockResolvedValue({}));

describe("the Console Home adapter", () => {
  it("reads the one needs-you endpoint with no query", async () => {
    await getNeedsYou();
    expect(get).toHaveBeenCalledWith("/v1/needs-you");
  });
  it("sends only the work-log query parts it was given", async () => {
    await getWorkLog();
    expect(get).toHaveBeenLastCalledWith("/v1/work-log", {});
    await getWorkLog({ pillar: "inbox", days: 28, limit: 25, cursor: "c" });
    expect(get).toHaveBeenLastCalledWith("/v1/work-log", { pillar: "inbox", days: "28", limit: "25", cursor: "c" });
  });
  it("reads the tiles for N days and the setup checks", async () => {
    await getHomeTiles(28);
    expect(get).toHaveBeenLastCalledWith("/v1/home/tiles", { days: "28" });
    await getSetupChecks();
    expect(get).toHaveBeenLastCalledWith("/v1/home/setup-checks");
  });
});
