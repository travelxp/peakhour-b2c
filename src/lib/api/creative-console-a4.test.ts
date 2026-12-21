import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const patch = vi.fn();

vi.mock("@/lib/api", () => ({
  api: { get: (...a: unknown[]) => get(...a), patch: (...a: unknown[]) => patch(...a), post: vi.fn(), delete: vi.fn() },
  ApiError: class extends Error {},
}));

const { creativeApi } = await import("./creative");

beforeEach(() => {
  get.mockReset();
  patch.mockReset();
});

describe("Content Plan ideas for Make", () => {
  it("reads them from the creative route, with no ids (the session pins the business)", async () => {
    get.mockResolvedValue({ ideas: [] });
    await creativeApi.planIdeas();
    expect(get).toHaveBeenCalledWith("/v1/creative/plan-ideas");
  });
});

describe("the privacy switches", () => {
  it("send only the switch that changed", async () => {
    patch.mockResolvedValue({ learnFromHearts: false, finalsAsExamples: true });
    await creativeApi.setPrivacy({ learnFromHearts: false });
    expect(patch).toHaveBeenCalledWith("/v1/creative/memory/privacy", { learnFromHearts: false });
    await creativeApi.setPrivacy({ finalsAsExamples: true });
    expect(patch).toHaveBeenLastCalledWith("/v1/creative/memory/privacy", { finalsAsExamples: true });
  });
});

describe("What we've learned reads the picked window (GROWTHW)", () => {
  it("★sends from and to together, and sends neither when no window is picked", async () => {
    get.mockResolvedValue({});
    await creativeApi.memory({ from: "2026-11-23", to: "2026-12-20" });
    expect(get).toHaveBeenLastCalledWith("/v1/creative/memory", { from: "2026-11-23", to: "2026-12-20" });
    await creativeApi.memory();
    expect(get).toHaveBeenLastCalledWith("/v1/creative/memory", {});
    await creativeApi.memory({ from: "2026-11-23" });
    expect(get).toHaveBeenLastCalledWith("/v1/creative/memory", {});
  });
});
