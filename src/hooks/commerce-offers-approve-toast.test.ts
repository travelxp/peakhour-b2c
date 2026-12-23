import { describe, it, expect, vi } from "vitest";

/** A store or business switch while Approve is in flight unmounts the card; the answer still reaches the merchant as a toast. */
const h = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast: h }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { post: vi.fn(), get: vi.fn() }, newActionKey: () => ({}) };
});
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, isAuthenticated: true }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m1", path: (p: string) => p }) }));

const { toastApproveAnswer, goneApproveSuccess, goneApproveError, sameBusinessNow } = await import("./use-commerce-offers");
const { QueryClient } = await import("@tanstack/react-query");
const { ApiError } = await import("@/lib/api");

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
  it("rejected or expired is 'Not started.' with no Ideas waiting tail; approved but not set up points to Running", () => {
    h.warning.mockClear();
    toastApproveAnswer({ approved: false, start: { approved: false, status: "rejected", message: "This offer was declined." } } as never);
    expect(h.warning).toHaveBeenLastCalledWith("Not started. This offer was declined.");
    toastApproveAnswer({ approved: false, start: { approved: false, status: "approved" } } as never);
    expect(h.warning).toHaveBeenLastCalledWith(expect.stringContaining("Offers › Running"));
    expect(String(h.warning.mock.calls.at(-1)![0])).not.toContain("Ideas waiting");
  });
  it("closes the session when nothing was saved or the press was refused, never when it may be saved", () => {
    const abandon = vi.fn();
    goneApproveSuccess({ approved: false, start: { approved: false, liveState: "not_live", message: "No." } } as never, "s1", abandon);
    expect(abandon).toHaveBeenCalledWith("s1");
    abandon.mockClear();
    goneApproveSuccess({ approved: true, charged: true, peaks: 15, start: { approved: true, recommendationId: "r1" } } as never, "s1", abandon);
    expect(abandon).not.toHaveBeenCalled();
    goneApproveError(new ApiError("PRICE_UNAVAILABLE", "No price.", 503), "s1", abandon);
    expect(abandon).not.toHaveBeenCalled();
    goneApproveError(new ApiError("QUOTE_NOT_HONOURED", "Price moved.", 409), "s1", abandon);
    expect(abandon).toHaveBeenCalledWith("s1");
    abandon.mockClear();
    goneApproveError(new ApiError("ALREADY_APPROVED", "Done.", 409), "s1", abandon);
    expect(abandon).not.toHaveBeenCalled();
    // a business switch: the close would go to the other business, so it is left to the stale sweep
    goneApproveError(new ApiError("QUOTE_NOT_HONOURED", "Price moved.", 409), "s1", abandon, false);
    goneApproveSuccess({ approved: false, start: { approved: false, liveState: "not_live" } } as never, "s1", abandon, false);
    expect(abandon).not.toHaveBeenCalled();
  });
  it("a lost reply never abandons, whatever the status", () => {
    const abandon = vi.fn();
    goneApproveError(new ApiError("REQUEST_TIMEOUT", "Timed out.", 408), "s1", abandon);
    goneApproveError(new ApiError("PARSE_ERROR", "Lost.", 200), "s1", abandon);
    goneApproveError(new ApiError("NETWORK", "Offline.", 0), "s1", abandon);
    goneApproveError(new Error("offline"), "s1", abandon);
    expect(abandon).not.toHaveBeenCalled();
  });
  it("a real business switch is seen from the auth state when the press settles", () => {
    const qc = new QueryClient();
    qc.setQueryData(["me"], { business: { _id: "b1" } });
    expect(sameBusinessNow(qc, "b1")).toBe(true);
    qc.setQueryData(["me"], { business: { _id: "b2" } });
    expect(sameBusinessNow(qc, "b1")).toBe(false);
    const abandon = vi.fn();
    goneApproveError(new ApiError("QUOTE_NOT_HONOURED", "Price moved.", 409), "s1", abandon, sameBusinessNow(qc, "b1"));
    expect(abandon).not.toHaveBeenCalled();
  });
  it("ALREADY_APPROVED reads as the outcome it has and APPROVAL_IN_PROGRESS is neutral, not an error", () => {
    h.error.mockClear();
    h.success.mockClear();
    h.info.mockClear();
    const abandon = vi.fn();
    goneApproveError(new ApiError("ALREADY_APPROVED", "Already.", 409, undefined, { liveState: "setting_up", campaignId: "c1" }), "s1", abandon);
    expect(h.success).toHaveBeenCalledWith(expect.stringContaining("Setting up in Shopify"));
    goneApproveError(new ApiError("APPROVAL_IN_PROGRESS", "Being approved.", 409), "s1", abandon);
    expect(h.info).toHaveBeenCalled();
    expect(h.error).not.toHaveBeenCalled();
    expect(abandon).not.toHaveBeenCalled();
  });
  it("ALREADY_APPROVED without a liveState reads the row's status as the card does; the toast words the Peaks as the card does", () => {
    h.warning.mockClear();
    const abandon = vi.fn();
    goneApproveError(new ApiError("ALREADY_APPROVED", "Already.", 409, undefined, { approvalStatus: "rejected" }), "s1", abandon);
    expect(h.warning).toHaveBeenLastCalledWith(expect.stringContaining("Not started."));
    expect(String(h.warning.mock.calls.at(-1)![0])).not.toContain("Running");
    goneApproveError(new ApiError("ALREADY_APPROVED", "Already.", 409, undefined, { approvalStatus: "approved" }), "s1", abandon);
    expect(h.warning).toHaveBeenLastCalledWith(expect.stringContaining("Approved, but not set up"));
    toastApproveAnswer({ approved: true, charged: true, peaks: 15, start: { approved: true, liveState: "not_live" } } as never);
    const t = String(h.warning.mock.calls.at(-1)![0]);
    expect(t).toContain("15 Peaks used.");
    expect(t).not.toContain("Nothing more is charged");
  });
  it("an unsaved answer gets the card's own sentence; ALREADY_APPROVED names it as saved earlier", () => {
    h.warning.mockClear();
    const abandon = vi.fn();
    goneApproveSuccess({ approved: false, start: { approved: false, liveState: "not_live" } } as never, "s1", abandon);
    expect(h.warning).toHaveBeenLastCalledWith("This offer could not be started. Nothing was charged.");
    expect(abandon).toHaveBeenCalledWith("s1");
    goneApproveError(new ApiError("ALREADY_APPROVED", "Already.", 409, undefined, { start: { liveState: "not_live", approved: true, campaignId: "c1" }, charged: true }), "s1", abandon);
    expect(String(h.warning.mock.calls.at(-1)![0])).toContain("saved earlier; nothing more was charged");
  });
  it("approved, not live and not retrying points to Ended before any status branch", () => {
    h.warning.mockClear();
    toastApproveAnswer({ approved: true, start: { approved: true, liveState: "not_live", status: "approved", campaignId: "c1" } } as never);
    expect(String(h.warning.mock.calls.at(-1)![0])).toContain("Offers › Ended");
  });
  it("names the charge with the quoted Peaks, or says Peaks were used, when the answer carries no figure", () => {
    h.success.mockClear();
    toastApproveAnswer({ approved: true, charged: true, start: { approved: true, liveState: "live" } } as never, 15);
    expect(String(h.success.mock.calls.at(-1)![0])).toContain("15 Peaks used.");
    toastApproveAnswer({ approved: true, charged: true, start: { approved: true, liveState: "live" } } as never);
    expect(String(h.success.mock.calls.at(-1)![0])).toContain("Peaks were used.");
  });
});
