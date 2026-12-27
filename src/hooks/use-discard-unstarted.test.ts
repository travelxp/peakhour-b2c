import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";

const creative = vi.fn();
const deleteCreative = vi.fn();
vi.mock("@tanstack/react-query", async (orig) => ({ ...(await orig<object>()), useMutation: (o: { mutationFn: unknown }) => o }));
vi.mock("@/lib/api/creative-studio", async (orig) => ({ ...(await orig<object>()), studioApi: { creative } }));
vi.mock("@/lib/api/creative", async (orig) => ({ ...(await orig<object>()), creativeApi: { deleteCreative } }));
const { useDiscardUnstarted: discardHook } = await import("./use-studio-flow");
// useMutation is stubbed to hand its options back, so this is a plain call.
const run = (discardHook() as unknown as { mutationFn: (id: string) => Promise<boolean> }).mutationFn;

beforeEach(() => {
  creative.mockReset();
  deleteCreative.mockReset().mockResolvedValue({});
});

describe("useDiscardUnstarted", () => {
  it("puts away a plan nothing was started from", async () => {
    creative.mockResolvedValue({ status: "brief" });
    expect(await run("c1")).toBe(true);
    expect(deleteCreative).toHaveBeenCalledWith("c1");
  });
  it.each(["making_previews", "previews_ready", "previews_failed", "has_final"])("★never deletes a plan that has started (%s)", async (status) => {
    creative.mockResolvedValue({ status });
    expect(await run("c1")).toBe(false);
    expect(deleteCreative).not.toHaveBeenCalled();
  });
  it("a plan that is already gone counts as put away", async () => {
    creative.mockRejectedValue(new ApiError("NOT_FOUND", "gone", 404));
    expect(await run("c1")).toBe(true);
    expect(deleteCreative).not.toHaveBeenCalled();
  });
  it("a status that can't be read deletes nothing", async () => {
    creative.mockRejectedValue(new Error("offline"));
    await expect(run("c1")).rejects.toThrow();
    expect(deleteCreative).not.toHaveBeenCalled();
  });
});
