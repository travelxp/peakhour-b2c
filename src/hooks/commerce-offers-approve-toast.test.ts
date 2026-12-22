import { describe, it, expect, vi } from "vitest";

/** A store or business switch while Approve is in flight unmounts the card; the answer still reaches the merchant as a toast. */
const h = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: h }));
vi.mock("@/lib/api", () => ({ api: { post: vi.fn(), get: vi.fn() }, newActionKey: () => ({}) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, isAuthenticated: true }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m1", path: (p: string) => p }) }));

const { toastApproveAnswer } = await import("./use-commerce-offers");

describe("approve answer with the card gone", () => {
  it("names the Peaks and says the offer was approved", () => {
    toastApproveAnswer({ approved: true, charged: true, peaks: 15, start: { approved: true } } as never);
    expect(h.success).toHaveBeenCalledWith(expect.stringContaining("15 Peaks used."));
  });
  it("says a saved but not started offer is not started, with the Peaks", () => {
    toastApproveAnswer({ approved: false, charged: true, peaks: 15, start: { approved: false, message: "The profit check moved." } } as never);
    expect(h.warning).toHaveBeenCalledWith(expect.stringContaining("The profit check moved. 15 Peaks used."));
  });
  it("decides from liveState first: not_live is never a green 'Offer approved'", () => {
    h.success.mockClear();
    h.warning.mockClear();
    toastApproveAnswer({ approved: true, charged: true, peaks: 15, start: { approved: true, liveState: "not_live" } } as never);
    expect(h.success).not.toHaveBeenCalled();
    expect(h.warning).toHaveBeenCalledWith(expect.stringContaining("15 Peaks used."));
    toastApproveAnswer({ approved: true, start: { approved: true, liveState: "setting_up" } } as never);
    expect(h.success).toHaveBeenCalledWith(expect.stringContaining("Setting up in Shopify"));
  });
});
