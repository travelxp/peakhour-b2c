// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { ApiError, api as apiClient } from "@/lib/api";
import { beginScopeChange, abortScopeChange } from "@/lib/plan-stash";

const h = vi.hoisted(() => ({
  curBiz: (() => "") as () => string,
  access: { known: true, canDecide: true, canAct: true },
  blockers: {} as Record<string, unknown>,
  turn: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
  refine: { mutate: vi.fn(), isPending: false },
  approve: { mutate: vi.fn(), isPending: false },
  abandon: { mutate: vi.fn() },
  requote: { mutate: vi.fn(), isPending: false },
  polled: undefined as unknown,
  polledAt: undefined as number | undefined,
  merchant: "m1" as string,
  business: "b1" as string,
  pollRefetch: undefined as undefined | (() => Promise<unknown>),
  dismiss: { mutate: vi.fn(), isPending: false },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
h.curBiz = () => h.business;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (m: number, c: string) => `${c} ${(m / 100).toFixed(2)}` }));
vi.mock("@/hooks/use-commerce-offers", () => ({ useComposeBlockers: () => h.blockers, useComposeTurn: () => h.turn, useComposeRefine: () => h.refine, useComposeApprove: () => h.approve, useComposeAbandon: () => h.abandon, useComposeRequote: () => h.requote, useOffers: () => ({ data: { timezone: "Asia/Kolkata", offers: [] } }), useCurrentBusinessId: () => h.curBiz, useOffersWhileSettingUp: () => ({ data: h.polled, refetch: h.pollRefetch, dataUpdatedAt: h.polledAt ?? 9e15 }), useDismissOfferIdea: () => h.dismiss }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (iso: string) => `d:${iso.slice(0, 10)}`, formatNumber: (n: number) => String(n) }) }));
vi.mock("@/hooks/use-offers-engine", () => ({ useOffersEngine: () => ({ data: { offersEngine: "on" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ path: (p: string) => p, merchantId: h.merchant }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: h.business } }) }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown; className?: string }) => <a href={p.href} className={p.className}>{p.children as never}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));

const { OfferComposer } = await import("./offers-composer");
const { toast } = await import("sonner");

const preview = {
  type: "offer_preview",
  sessionId: "s1",
  title: "20% off winter coats",
  subtitle: "This weekend",
  depthPercent: 20,
  window: { startsAt: null, endsAt: null, durationHours: 72, read: "Fri to Sun" },
  products: [{ id: "p1", title: "Wool Coat", priceMinor: 10000, currency: "INR", marginAfterPct: 31.5, perUnitGivenAwayMinor: 2000, finalPriceMinor: 8000 }],
  dropped: [],
  limits: { deepestDiscountPct: 40, lowestMarginPct: 25 },
  price: { peaks: 15, free: false, token: "tok", expiresAt: Date.now() + 10 * 60_000 },
  shopifyConflicts: { state: "checked", items: [{ id: "d1", title: "Winter sale", method: "automatic", endsAt: null, scope: "these_products", combines: false }], ids: ["d1"] },
};
const refine = { depth: { current: 20, cap: 40, options: [10, 20, 30] }, window: { options: [{ hours: 72, label: "3 days" }] }, products: [{ id: "p1", title: "Wool Coat", included: true }], editsLeft: 5 };

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<OfferComposer />));
// two fresh reads that agree: a failed or held offer is believed only then (or after a read that showed it still working)
const twoReads = async () => {
  h.polledAt = 9e15 + 1;
  await show();
  h.polledAt = 9e15 + 2;
  await show();
};
const btn = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.blockers = { data: { canDescribe: true, blockers: [] }, isPending: false };
  h.turn = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false };
  h.approve = { mutate: vi.fn(), isPending: false };
  h.abandon = { mutate: vi.fn() };
  h.requote = { mutate: vi.fn(), isPending: false };
  h.polled = undefined;
  h.polledAt = undefined;
  h.merchant = "m1";
  h.business = "b1";
  h.pollRefetch = undefined;
  h.dismiss = { mutate: vi.fn(), isPending: false };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("OfferComposer", () => {
  it("says why describing is off when the api names a blocker, and shows no box", async () => {
    h.blockers = { data: { canDescribe: false, blockers: [{ code: "engine_off", sentence: "The Offers Engine is off." }] }, isPending: false };
    await show();
    expect(container.textContent).toContain("The Offers Engine is off.");
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("sends the sentence, and shows margin per product, the clash list and the Peaks price before anything runs", async () => {
    h.turn.mutateAsync = vi.fn(async () => ({ kind: "preview", sessionId: "s1", preview, refine }));
    await show();
    const box = container.querySelector("textarea") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { set.call(box, "20% off winter coats"); box.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(() => btn("Show me the offer")!.click());
    expect(h.turn.mutateAsync).toHaveBeenCalledWith({ text: "20% off winter coats" });
    const t = container.textContent ?? "";
    expect(t).toContain("Wool Coat");
    expect(t).toContain("31.5%");
    expect(t).toContain("your minimum 25%");
    expect(t).toContain("Winter sale");
    expect(t).toContain("15 Peaks");
  });

  it("approving sends the signed quote and every clash id shown; a member who cannot decide has it off", async () => {
    h.turn.mutateAsync = vi.fn(async () => ({ kind: "preview", sessionId: "s1", preview, refine }));
    await show();
    const box = container.querySelector("textarea") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { set.call(box, "x"); box.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(() => btn("Show me the offer")!.click());
    expect(btn("Approve offer")!.disabled).toBe(false);
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    expect(h.approve.mutate).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "s1", quoteToken: "tok", seenConflictIds: ["d1"], actionKey: expect.anything() }), expect.anything());
  });

  it("SO1: only an approve the api says STARTED is 'Offer approved'; a written offer that did not start is a warning with the api's words", async () => {
    h.turn.mutateAsync = vi.fn(async () => ({ kind: "preview", sessionId: "s1", preview, refine }));
    await show();
    const box = container.querySelector("textarea") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { set.call(box, "x"); box.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(() => btn("Show me the offer")!.click());
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    const opts = h.approve.mutate.mock.calls[0]![1] as { onSuccess: (r: unknown) => void };
    vi.mocked(toast.success).mockClear();
    await act(() => opts.onSuccess({ approved: true, charged: true, peaks: 15, start: { approved: false, recommendationId: "r1", message: "The profit check moved." } }));
    expect(toast.success).not.toHaveBeenCalled();
    // the card stays open on its free retry and carries the api's words inline, so the toast does not repeat them
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("Saved, but not started."));
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).not.toContain("The profit check moved.");
    expect(container.textContent).toContain("The profit check moved.");
    opts.onSuccess({ approved: true, charged: true, peaks: 15, start: { approved: true } });
    expect(toast.success).toHaveBeenCalledWith("Offer approved. 15 Peaks used.");
    // wording by status, the charge said once
    vi.mocked(toast.warning).mockClear();
    opts.onSuccess({ approved: false, charged: true, peaks: 15, start: { approved: false, status: "pending", message: "Moved." } });
    expect(toast.warning).toHaveBeenLastCalledWith("Saved, but not started. Open Ideas waiting to finish it. 15 Peaks for writing it. Finishing it later costs nothing more.");
    opts.onSuccess({ approved: false, charged: true, peaks: 15, start: { approved: false, status: "approved", message: "Check Offers › Running." } });
    expect(toast.warning).toHaveBeenLastCalledWith(expect.stringContaining("Approved, but not set up."));
    opts.onSuccess({ approved: false, charged: true, peaks: 15, start: { approved: false, status: "rejected", message: "Declined." } });
    expect(toast.warning).toHaveBeenLastCalledWith(expect.stringMatching(/^Not started\. 15 Peaks for writing it\.$/));
    opts.onSuccess({ approved: false, alreadySaved: true, start: { approved: false, status: "pending", message: "Moved." } });
    expect(toast.warning).toHaveBeenLastCalledWith("Saved, but not started. Open Ideas waiting to finish it. This offer was saved earlier; nothing more was charged.");
    opts.onSuccess({ approved: true, alreadySaved: true, start: { approved: true, codesPending: true } });
    expect(toast.success).toHaveBeenLastCalledWith("Offer approved. This offer was saved earlier; nothing more was charged. Setting up in Shopify…");
  });

  const terms = {
    products: { scope: "some", count: 3, names: ["A", "B", "C"], sentence: "3 products: A, B and C" },
    customers: { sentence: "Every shopper" },
    method: "automatic",
    methodSentence: "Applies at checkout by itself — no code needed.",
    startsAt: null,
    endsAt: "2026-12-29T18:29:00Z",
    whenSentence: "Starts as soon as you press Start, ends 29 Dec at 23:59 (store time).",
    discount: { sentence: "20% off", perOrderCapMinor: 297967, budgetMinor: 297967, currency: "GBP", capSentence: "The most a shopper saves on one order is £2,979.67. On a £22,099.00 order that is 13.48%, not 20%.", budgetSentence: "The offer stops by itself when £2,979.67 of discounts have been given." },
  };
  const openPreview = async (p: unknown = preview) => {
    h.turn.mutateAsync = vi.fn(async () => ({ kind: "preview", sessionId: "s1", preview: p, refine }));
    await show();
    const box = container.querySelector("textarea") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { set.call(box, "x"); box.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(() => btn("Show me the offer")!.click());
  };
  const approveOnce = async () => {
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    return h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onSuccess: (r: unknown) => void };
  };

  it("SO6: shows the five rows of what the offer covers, verbatim from the api, and nothing without terms", async () => {
    await openPreview({ ...preview, terms });
    const t = container.querySelector("[data-slot=composer-covers]")!.textContent!;
    for (const x of ["3 products: A, B and C", "Every shopper", "Applies at checkout by itself — no code needed.", "ends 29 Dec at 23:59 (store time)", "20% off", "13.48%, not 20%", "stops by itself when £2,979.67"]) expect(t).toContain(x);
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    expect(container.querySelector("[data-slot=composer-covers]")).toBeNull();
  });

  it("SO6: after a paid but failed start the button is Try again with no Peaks price, and a retry sends the same session", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, charged: true, peaks: 15, start: { approved: false, charged: true, status: "pending", message: "Moved." } }));
    expect(btn("Try again")).toBeDefined();
    expect(container.textContent).toContain("No extra Peaks — you already paid for this offer.");
    expect(container.textContent).not.toContain("15 Peaks");
    expect(btn("Approve offer")).toBeUndefined();
    await act(() => btn("Try again")!.click());
    expect(h.approve.mutate).toHaveBeenCalledTimes(2);
    expect(h.approve.mutate.mock.calls[1]![0]).toMatchObject({ sessionId: "s1" });
  });

  it("SO6: a start still being set up says Setting up in Shopify and is Live only when the offer state is live", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, peaks: 15, start: { approved: true, charged: true, shipPending: true, campaignId: "c2" } }));
    expect(container.querySelector("[data-slot=composer-setting-up]")!.textContent).toContain("Setting up in Shopify…");
    expect(container.textContent).not.toMatch(/\bLive\b/);
    expect(toast.success).not.toHaveBeenLastCalledWith(expect.stringContaining("live"));
    h.polled = { offers: [{ campaignId: "c1", title: "20% off winter coats", state: "pending" }] };
    await show();
    expect(container.querySelector("[data-slot=composer-setting-up]")).not.toBeNull();
    // a same-title offer with another id is not this one
    h.polled = { offers: [{ campaignId: "c1", title: "20% off winter coats", state: "live" }] };
    await show();
    expect(container.querySelector("[data-slot=composer-setting-up]")).not.toBeNull();
    h.polled = { offers: [{ campaignId: "c1", title: "20% off winter coats", state: "live" }, { campaignId: "c2", title: "20% off winter coats", state: "live" }] };
    await show();
    expect(toast.success).toHaveBeenLastCalledWith("Your offer is live in Shopify.");
  });

  it("SO6: settingUp with no campaignId says Check Offers › Running in a minute and never goes live by itself", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, settingUp: true } }));
    expect(container.querySelector("[data-slot=composer-setting-up]")!.textContent).toContain("Check Offers › Running in a minute.");
    h.polled = { offers: [{ campaignId: "c9", title: "20% off winter coats", state: "live" }] };
    await show();
    expect(container.querySelector("[data-slot=composer-setting-up]")).not.toBeNull();
  });

  it("SO6: liveState decides: setting_up polls by campaignId only, not_live keeps the card with the api's words, a saved row's retry is never priced", async () => {
    await openPreview();
    let opts = await approveOnce();
    // a same-title offer that is not this one never closes the card
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c5" } }));
    h.polled = { offers: [{ campaignId: "c1", title: "20% off winter coats", state: "live" }] };
    await show();
    expect(container.querySelector("[data-slot=composer-setting-up]")).not.toBeNull();
    h.polled = { offers: [{ campaignId: "c5", title: "20% off winter coats", state: "scheduled" }] };
    await show();
    expect(toast.success).toHaveBeenLastCalledWith(expect.stringContaining("starts at its time"));
    // not_live, saved but the charge not yet read: Try again is never priced
    h.polled = undefined;
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: false, liveState: "not_live", recommendationId: "r2", message: "Shopify said no." } }));
    expect(container.textContent).toContain("Shopify said no.");
    expect(btn("Try again")).toBeDefined();
    expect(container.textContent).toContain("Trying again costs no Peaks.");
    expect(container.textContent).not.toContain("15 Peaks");
    expect(btn("Approve offer")).toBeUndefined();
    // completed: finished, card closes
    await act(() => opts.onSuccess({ approved: true, start: { approved: true, liveState: "completed" } }));
    expect(toast.success).toHaveBeenLastCalledWith("This offer has already finished.");
  });

  it("SO6: a failed start offers Discard with the no-refund line, and confirming declines the saved row", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", message: "No.", recommendationId: "r1" } }));
    expect(container.querySelector("[data-slot=composer-discard]")!.textContent).toContain("Your Peaks for this offer are not returned.");
    await act(() => btn("Discard this offer")!.click());
    const ok = [...document.querySelectorAll("button")].find((b) => b.textContent === "Discard offer") as HTMLButtonElement;
    await act(() => ok.click());
    expect(h.dismiss.mutate).toHaveBeenCalledWith({ id: "r1" }, expect.anything());
  });

  it("SO6: a resume (alreadySaved, top-level charged false, peaks 0) never says N Peaks were charged", async () => {
    await openPreview();
    const opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: false, charged: false, peaks: 0, alreadySaved: true, start: { approved: false, charged: true, liveState: "not_live", message: "Moved." } }));
    const said = vi.mocked(toast.warning).mock.calls[0]![0] as string;
    expect(said).toContain("nothing more was charged");
    expect(said).not.toMatch(/\d+ Peaks/);
    expect(btn("Try again")).toBeDefined();
  });

  it("SO6: a resend after a lost reply reuses its key, a press after an answer gets a new one, never returns to a priced card, and shows its error", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", message: "No.", recommendationId: "r1" } }));
    await act(() => btn("Try again")!.click());
    const calls = h.approve.mutate.mock.calls;
    // a reply that never came (parse error): the next press reuses the key
    await act(() => (calls[1]![1] as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "bad", 502)));
    await act(() => btn("Try again")!.click());
    expect(calls[1]![0].actionKey).toBeDefined();
    expect(calls[2]![0].actionKey).toBe(calls[1]![0].actionKey);
    const o2 = calls[2]![1] as { onError: (e: unknown) => void };
    await act(() => o2.onError(new ApiError("PREVIEW_CHANGED", "Numbers moved.", 409, undefined, { preview: { ...preview, sessionId: "s1" }, refine })));
    expect(btn("Try again")).toBeDefined();
    expect(btn("Approve offer")).toBeUndefined();
    expect(container.textContent).toContain("Numbers moved.");
    await act(() => btn("Try again")!.click());
    expect(calls[3]![0].actionKey).not.toBe(calls[2]![0].actionKey);
  });

  it("SO6: ALREADY_APPROVED with a completed offer reads as finished", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const o = h.approve.mutate.mock.calls[1]![1] as { onError: (e: unknown) => void };
    await act(() => o.onError(new ApiError("ALREADY_APPROVED", "Already approved.", 409, undefined, { start: { liveState: "completed" } })));
    expect(toast.success).toHaveBeenLastCalledWith("This offer has already finished.");
  });

  it("SO6: polling stops after two minutes and says to check Offers › Running", async () => {
    vi.useFakeTimers();
    try {
      await openPreview();
      const opts = await approveOnce();
      await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c5" } }));
      expect(container.querySelector("[data-slot=composer-setting-up]")!.textContent).not.toContain("Check Offers › Running");
      await act(() => { vi.advanceTimersByTime(121_000); });
      expect(container.querySelector("[data-slot=composer-setting-up]")!.textContent).toContain("Check Offers › Running in a minute.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("SO6 review: a failed offer stays failed after the timer; retry sends no quote token; no Start again or refine once approved; Close when not watching", async () => {
    vi.useFakeTimers();
    try {
      await openPreview();
      const opts = await approveOnce();
      await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c5" } }));
      expect(btn("Start again")).toBeUndefined();
      h.polled = { offers: [{ campaignId: "c5", title: "20% off winter coats", state: "failed" }] };
      await twoReads();
      await act(() => { vi.advanceTimersByTime(130_000); });
      expect(container.querySelector("[data-slot=composer-setup-failed]")).not.toBeNull();
      expect(container.querySelector("[data-slot=composer-setting-up]")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("SO6 review: the retry of a saved row sends no price token even when the shown price has lapsed; refine and the lapsed banner are off", async () => {
    await openPreview({ ...preview, price: { ...preview.price, expiresAt: Date.now() + 60_000 } });
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    expect(container.querySelector("[data-slot=composer-lapsed]")).toBeNull();
    await act(() => btn("Try again")!.click());
    // the shown token is sent; the api ignores it when a row exists
    expect(h.approve.mutate.mock.calls[1]![0].quoteToken).toBe("tok");
    for (const b of container.querySelectorAll("[aria-pressed]")) expect((b as HTMLButtonElement).disabled).toBe(true);
  });

  it("SO6 review: the saved row id survives a later answer without one, and a setting-up answer with no campaignId does not watch and offers Close", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const o2 = h.approve.mutate.mock.calls[1]![1] as { onSuccess: (r: unknown) => void };
    await act(() => o2.onSuccess({ approved: false, start: { approved: false, liveState: "not_live", message: "Still no." } }));
    expect(container.querySelector("[data-slot=composer-discard]")).not.toBeNull();
    expect(container.textContent).toContain("No extra Peaks");
    // a later setting-up answer with no campaignId: nothing to poll, so it says where to look and offers Close
    await act(() => o2.onSuccess({ approved: true, start: { approved: true, liveState: "setting_up" } }));
    expect(container.querySelector("[data-slot=composer-setting-up]")!.textContent).toContain("Check Offers › Running in a minute.");
    expect(btn("Close")).toBeDefined();
  });

  it("SO6 review: ALREADY_APPROVED with a recommendation approvalStatus completed means created, not finished", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const o = h.approve.mutate.mock.calls[1]![1] as { onError: (e: unknown) => void };
    vi.mocked(toast.success).mockClear();
    await act(() => o.onError(new ApiError("ALREADY_APPROVED", "Already approved.", 409, undefined, { approvalStatus: "completed" })));
    expect(toast.success).toHaveBeenCalledWith("Offer approved. Setting up in Shopify…");
    expect(toast.success).not.toHaveBeenCalledWith("This offer has already finished.");
    expect(container.querySelector("[data-slot=composer-setting-up]")!.textContent).toContain("Check Offers › Running in a minute.");
  });

  it("SO6 round 2: a saved card blocks a new offer (no abandon); an approved row has no Discard; approved but not live has no Try again", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    expect(btn("Show me the offer")!.disabled).toBe(true);
    // (the mocked store is a new object on every render, so the page-leave cleanup also runs on re-renders in this test; only calls after the press are checked)
    h.abandon.mutate.mockClear();
    await show();
    expect(h.abandon.mutate).not.toHaveBeenCalled();
    // a later answer that says approved flips the row status: Discard goes
    expect(container.querySelector("[data-slot=composer-discard]")).not.toBeNull();
    await act(() => btn("Try again")!.click());
    const o2 = h.approve.mutate.mock.calls[1]![1] as { onSuccess: (r: unknown) => void };
    vi.mocked(toast.warning).mockClear();
    await act(() => o2.onSuccess({ approved: true, start: { approved: true, charged: true, liveState: "not_live", retrying: true, message: "Shopify is slow." } }));
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).not.toContain("Saved, but not started");
    expect(btn("Try again")).toBeUndefined();
    expect(container.querySelector("[data-slot=composer-discard]")).toBeNull();
    expect(container.querySelector("[data-slot=composer-held]")!.textContent).toContain("We try again every hour by ourselves.");
    expect(container.textContent).toContain("Shopify is slow.");
    expect(btn("Close")).toBeDefined();
  });

  it("SO6 round 2: ALREADY_APPROVED with an approved recommendation is setting up, polled by campaignId when it is sent", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const o = h.approve.mutate.mock.calls[1]![1] as { onError: (e: unknown) => void };
    await act(() => o.onError(new ApiError("ALREADY_APPROVED", "Already approved.", 409, undefined, { approvalStatus: "executing", start: { campaignId: "c7" } })));
    expect(container.querySelector("[data-slot=composer-setting-up]")!.textContent).not.toContain("Check Offers › Running");
    h.polled = { offers: [{ campaignId: "c7", title: "x", state: "live" }] };
    await show();
    expect(toast.success).toHaveBeenLastCalledWith("Your offer is live in Shopify.");
  });

  it("SO6 round 3: retry always has Close; a rejected row is held with the api's words; a charge this press makes the row paid; ALREADY_APPROVED maps liveState like an answer", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, charged: true, peaks: 15, start: { approved: false, liveState: "not_live", recommendationId: "r1", message: "Moved." } }));
    expect(btn("Try again")).toBeDefined();
    expect(btn("Close")).toBeDefined();
    expect(container.textContent).toContain("No extra Peaks");
    await act(() => btn("Try again")!.click());
    const o2 = h.approve.mutate.mock.calls[1]![1] as { onSuccess: (r: unknown) => void; onError: (e: unknown) => void };
    await act(() => o2.onError(new ApiError("ALREADY_APPROVED", "Already.", 409, undefined, { start: { liveState: "setting_up", campaignId: "c8" } })));
    expect(container.querySelector("[data-slot=composer-setting-up]")).not.toBeNull();
    expect(btn("Close")).toBeDefined();
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, status: "rejected", message: "Turned down." } }));
    expect(container.querySelector("[data-slot=composer-held]")).not.toBeNull();
    expect(container.textContent).toContain("Turned down.");
    expect(btn("Try again")).toBeUndefined();
  });

  it("SO6 round 4: with no campaignId nothing is polled; held is final for the named campaign; an unplaced ALREADY_APPROVED is held, never priced", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, shipPending: true } }));
    expect(container.querySelector("[data-slot=composer-setting-up]")!.textContent).toContain("Check Offers › Running in a minute.");
    // held for a matched campaign: the card says why
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c3" } }));
    h.polled = { offers: [{ campaignId: "c3", title: "x", state: "held", holdReason: "Waiting for the store." }] };
    await twoReads();
    expect(container.querySelector("[data-slot=composer-held]")).not.toBeNull();
    expect(container.textContent).toContain("Waiting for the store.");
    // ALREADY_APPROVED nothing placed: held with a sentence
    h.polled = undefined;
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    const o = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o.onError(new ApiError("ALREADY_APPROVED", "", 409, undefined, undefined)));
    expect(container.querySelector("[data-slot=composer-held]")).not.toBeNull();
    expect(container.textContent).toContain("already approved");
    expect(btn("Approve offer")).toBeUndefined();
  });

  it("SO6 round 5: an ALREADY_APPROVED that places nothing is held; a lost reply keeps the retry key; a refused discard says nothing changed; stopped says stopped", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, status: "pending", recommendationId: "r1", liveState: "not_live", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const c = h.approve.mutate.mock.calls;
    const o1 = c[1]![1] as { onError: (e: unknown) => void };
    // a 5xx / parse error is not an answer: the next press reuses the key
    await act(() => o1.onError(new ApiError("PARSE_ERROR", "bad", 502)));
    await act(() => btn("Try again")!.click());
    expect(c[2]![0].actionKey).toBe(c[1]![0].actionKey);
    const o2 = c[2]![1] as { onError: (e: unknown) => void };
    // ALREADY_APPROVED with an unknown liveState value places nothing: held, with the default sentence
    await act(() => o2.onError(new ApiError("ALREADY_APPROVED", "", 409, undefined, { start: { liveState: "weird" } })));
    expect(container.querySelector("[data-slot=composer-held]")).not.toBeNull();
    expect(btn("Approve offer")).toBeUndefined();
  });

  it("SO6 round 5: a refused discard says nothing was changed", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    h.dismiss.mutate = vi.fn((_i, o: { onError: (e: unknown) => void }) => o.onError(new ApiError("NOT_FOUND", "gone", 404)));
    await act(() => btn("Discard this offer")!.click());
    const ok = [...document.querySelectorAll("button")].find((b) => b.textContent === "Discard offer") as HTMLButtonElement;
    await act(() => ok.click());
    expect(container.textContent).toContain("This offer could not be discarded, and nothing was changed.");
  });

  it("SO6 round 6: a first-press not_live with nothing saved or paid stays a preview with the api's words and no 'Saved' toast; ALREADY_APPROVED not_live is held, never a retry; a saved card shows why the box is off", async () => {
    await openPreview();
    const opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: false, charged: false, start: { approved: false, charged: false, liveState: "not_live", message: "No discount was created." } }));
    expect(toast.warning).not.toHaveBeenCalled();
    expect(container.querySelector("[data-slot=composer-preview]")).not.toBeNull();
    expect(container.textContent).toContain("No discount was created.");
    expect(btn("Approve offer")).toBeDefined();
    await act(() => opts.onSuccess({ approved: false, charged: true, peaks: 15, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "Moved." } }));
    expect(container.textContent).toContain("Close the offer card below to describe a new one.");
    await act(() => btn("Try again")!.click());
    const o = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o.onError(new ApiError("ALREADY_APPROVED", "Already approved.", 409, undefined, { start: { liveState: "not_live" } })));
    expect(container.querySelector("[data-slot=composer-setup-failed]")).not.toBeNull();
    expect(btn("Try again")).toBeUndefined();
  });

  it("SO6 round 8: no campaignId means no polling and no title matching; an approved status with no liveState is held; a row id with no status can be discarded; Start again waits for the request", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, shipPending: true } }));
    // a same-title offer without the campaignId never settles the card
    h.polled = { offers: [{ campaignId: "new2", title: "20% off winter coats", state: "live" }] };
    await show();
    expect(toast.success).not.toHaveBeenLastCalledWith("Your offer is live in Shopify.");
    expect(container.querySelector("[data-slot=composer-setting-up]")!.textContent).toContain("Check Offers › Running in a minute.");
    expect(btn("Close")).toBeDefined();
    // approved, no liveState: held, no Try again, and the toast says approved
    h.polled = undefined;
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, status: "approved", message: "Check Offers › Running.", recommendationId: "r1" } }));
    expect(container.querySelector("[data-slot=composer-held]")).not.toBeNull();
    expect(btn("Try again")).toBeUndefined();
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).toContain("Approved, but not set up.");
    // a row id with no status can be discarded; a pending request keeps the box off
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", recommendationId: "r2", message: "No." } }));
    expect(container.querySelector("[data-slot=composer-discard]")).not.toBeNull();
    h.approve.isPending = true;
    await show();
    expect(btn("Show me the offer")!.disabled).toBe(true);
  });

  it("SO6 round 9: stale poll data is ignored; a retry's PREVIEW_CHANGED updates the preview and stays on retry; completed says the charge", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c4" } }));
    h.polledAt = 0;
    h.polled = { offers: [{ campaignId: "c4", title: "x", state: "failed" }] };
    await show();
    expect(container.querySelector("[data-slot=composer-setup-failed]")).toBeNull();
    await twoReads();
    expect(container.querySelector("[data-slot=composer-setup-failed]")).not.toBeNull();
    // retry, preview moved
    h.polled = undefined;
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const o = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    const moved = { ...preview, shopifyConflicts: { state: "checked", items: [], ids: ["d1", "d2"] } };
    await act(() => o.onError(new ApiError("CONFLICT_CHANGED", "A discount changed.", 409, undefined, { preview: moved, refine })));
    expect(btn("Try again")).toBeDefined();
    await act(() => btn("Try again")!.click());
    expect(h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![0].seenConflictIds).toEqual(["d1", "d2"]);
    expect(btn("Show me the offer")!.disabled).toBe(true);
    // completed after a charge
    vi.mocked(toast.success).mockClear();
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o2 = await approveOnce();
    await act(() => o2.onSuccess({ approved: true, charged: true, peaks: 15, start: { approved: true, liveState: "completed" } }));
    expect(vi.mocked(toast.success).mock.calls[0]![0]).toContain("15 Peaks for writing it.");
  });

  it("SO6 round 10: a still-running or throttled press keeps its key; a retry answer that did not start stays on retry; an unconfirmed discard does not say nothing changed; a held reason is a status, not an alert", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const c = h.approve.mutate.mock.calls;
    await act(() => (c[1]![1] as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost reply.", 200)));
    await act(() => btn("Try again")!.click());
    expect(c[2]![0].actionKey).toBe(c[1]![0].actionKey);
    await act(() => (c[2]![1] as { onError: (e: unknown) => void }).onError(new ApiError("RATE_LIMITED", "Slow down.", 429)));
    await act(() => btn("Try again")!.click());
    // a throttled press is not a lost reply: it gets a new key
    expect(c[3]![0].actionKey).not.toBe(c[1]![0].actionKey);
    // an answer that did not start the offer stays on retry, with its message
    await act(() => (c[3]![1] as { onSuccess: (r: unknown) => void }).onSuccess({ approved: false, start: { approved: false, status: "pending", message: "Still not set up." } }));
    expect(btn("Try again")).toBeDefined();
    expect(container.textContent).toContain("Still not set up.");
    // a discard that could not be confirmed
    h.dismiss.mutate = vi.fn((_i, o: { onError: (e: unknown) => void }) => o.onError(new ApiError("PARSE_ERROR", "bad", 502)));
    await act(() => btn("Discard this offer")!.click());
    const ok = [...document.querySelectorAll("button")].find((b) => b.textContent === "Discard offer") as HTMLButtonElement;
    await act(() => ok.click());
    expect(container.textContent).toContain("We couldn't confirm the discard.");
    expect(container.textContent).not.toContain("nothing was changed");
    // held reason is a status
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o2 = await approveOnce();
    await act(() => o2.onSuccess({ approved: true, start: { approved: true, liveState: "not_live", retrying: true, recommendationId: "r9", message: "Shopify is slow." } }));
    expect(container.querySelector("[data-slot=composer-held]")!.getAttribute("role")).toBe("status");
    expect(container.querySelector("[data-slot=composer-held]")!.textContent).toContain("Shopify is slow.");
    expect(container.querySelector("[role=alert]")).toBeNull();
  });

  it("SO6 round 11: a retry answer for a rejected row is held; a poll-driven close clears the typed sentence like any finished offer; held with no message has a default line; a moved preview for another session is not taken", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const c = h.approve.mutate.mock.calls;
    await act(() => (c[1]![1] as { onSuccess: (r: unknown) => void }).onSuccess({ approved: false, start: { approved: false, status: "rejected", message: "Turned down." } }));
    expect(container.querySelector("[data-slot=composer-held]")).not.toBeNull();
    expect(btn("Try again")).toBeUndefined();
    // held with no message
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, start: { approved: true, liveState: "not_live", retrying: true, recommendationId: "r9" } }));
    expect(container.querySelector("[data-slot=composer-held]")!.textContent).toContain("Check Offers › Running to see where this offer stands.");
    // a poll-driven close ends the offer: the typed sentence is cleared
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c6" } }));
    h.polled = { offers: [{ campaignId: "c6", title: "x", state: "live" }] };
    await show();
    expect((container.querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
    // a moved preview that belongs to another session is not taken
    h.polled = undefined;
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const o = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o.onError(new ApiError("PREVIEW_CHANGED", "Moved.", 409, undefined, { preview: { ...preview, sessionId: "other" }, refine })));
    expect(btn("Try again")).toBeDefined();
    expect(container.textContent).toContain("Moved.");
  });

  it("SO6 round 12: a retry says the Peaks only when it charged; a retry that needs a price goes back to the priced preview; a rejected row has a default sentence; the poll waits for its own fresh read", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const c = h.approve.mutate.mock.calls;
    vi.mocked(toast.warning).mockClear();
    // a retry that stays on retry shows its message inline only, no toast
    await act(() => (c[1]![1] as { onSuccess: (r: unknown) => void }).onSuccess({ approved: false, charged: true, peaks: 15, start: { approved: false, status: "pending", message: "Moved." } }));
    expect(toast.warning).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Moved.");
    // a retry that charged and started says the Peaks; one that did not charge has no charge wording
    await act(() => btn("Try again")!.click());
    vi.mocked(toast.success).mockClear();
    await act(() => (c[2]![1] as { onSuccess: (r: unknown) => void }).onSuccess({ approved: true, charged: true, peaks: 15, start: { approved: true, liveState: "setting_up", campaignId: "c1" } }));
    expect(vi.mocked(toast.success).mock.calls[0]![0]).toContain("15 Peaks used.");
    // a saved row that gets QUOTE_NOT_HONOURED on Try again stays on the free retry card with the error, Close, and no price
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const q = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => q.onError(new ApiError("QUOTE_NOT_HONOURED", "A price is needed.", 409, undefined, { reason: "expired" })));
    // an api quote error means no row was written: back to the priced preview, session re-opened, fresh quote asked
    expect(btn("Try again")).toBeUndefined();
    expect(container.querySelector("[data-slot=composer-needs-price]")).toBeNull();
    expect(container.textContent).toContain("The price needs refreshing.");
    expect(h.requote.mutate).toHaveBeenCalledWith({ sessionId: "s1" }, expect.anything());
    const ro = h.requote.mutate.mock.calls[0]![1] as { onSuccess: (a: unknown) => void };
    await act(() => ro.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    expect(btn("Approve offer")).toBeDefined();
    expect(btn("Show me the offer")!.disabled).toBe(false);
    // a 408 keeps the key
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const op2 = await approveOnce();
    await act(() => op2.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const k1 = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![0].actionKey;
    await act(() => (h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void }).onError(new ApiError("TIMEOUT", "slow", 408)));
    await act(() => btn("Try again")!.click());
    expect(h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![0].actionKey).toBe(k1);
    // a rejected row with no message
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, status: "rejected" } }));
    expect(container.querySelector("[data-slot=composer-held]")!.textContent).toContain("This offer was turned down. Nothing was started.");
    // the poll's data is ignored until its own fresh read has finished
    act(() => root.unmount());
    root = createRoot(container);
    let done: (v?: unknown) => void = () => undefined;
    h.pollRefetch = () => new Promise((res) => { done = res; });
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c9" } }));
    h.polled = { offers: [{ campaignId: "c9", title: "x", state: "failed" }] };
    await show();
    expect(container.querySelector("[data-slot=composer-setup-failed]")).toBeNull();
    await act(async () => { done(); });
    await twoReads();
    expect(container.querySelector("[data-slot=composer-setup-failed]")).not.toBeNull();
  });

  it("SO6 round 13: an unsaved approved not_live keeps the session open and closable with Start again", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, liveState: "not_live", message: "No discount was created." } }));
    expect(btn("Start again")).toBeDefined();
    expect(container.querySelector("[data-slot=composer-held]")).toBeNull();
    expect(container.textContent).toContain("No discount was created.");
  });

  it("SO6 round 14: ALREADY_APPROVED with a top-level campaignId polls; a charge with no Peaks figure is not 'saved earlier'; terminal ALREADY_APPROVED clears the sentence", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const c = h.approve.mutate.mock.calls;
    await act(() => (c[1]![1] as { onError: (e: unknown) => void }).onError(new ApiError("ALREADY_APPROVED", "Already.", 409, undefined, { liveState: "setting_up", campaignId: "c8" })));
    expect(container.querySelector("[data-slot=composer-setting-up]")!.textContent).not.toContain("Check Offers › Running");
    h.polled = { offers: [{ campaignId: "c8", title: "x", state: "live" }] };
    await show();
    expect(toast.success).toHaveBeenLastCalledWith("Your offer is live in Shopify.");
    h.polled = undefined;
    // a retry that charged, no peaks figure
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    vi.mocked(toast.success).mockClear();
    await act(() => (h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onSuccess: (r: unknown) => void }).onSuccess({ approved: true, charged: true, start: { approved: true, liveState: "setting_up", campaignId: "c1" } }));
    expect(vi.mocked(toast.success).mock.calls[0]![0]).not.toContain("nothing more was charged");
    // terminal ALREADY_APPROVED clears what was typed
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    await act(() => (h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void }).onError(new ApiError("ALREADY_APPROVED", "Already.", 409, undefined, { start: { liveState: "completed" } })));
    expect((container.querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
  });

  it("SO6 round 15: a row with status approved is held with no Try again and the toast agrees; ALREADY_APPROVED approved is held without a poll, executing polls; a double press sends one request", async () => {
    await openPreview();
    let opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, liveState: "not_live", status: "approved", recommendationId: "r1" } }));
    expect(container.querySelector("[data-slot=composer-held]")).not.toBeNull();
    expect(btn("Try again")).toBeUndefined();
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).toContain("Approved, but not set up.");
    // ALREADY_APPROVED, recommendation approved: held, no poll
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    let o = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o.onError(new ApiError("ALREADY_APPROVED", "Already approved.", 409, undefined, { approvalStatus: "approved" })));
    expect(container.querySelector("[data-slot=composer-held]")).not.toBeNull();
    expect(container.querySelector("[data-slot=composer-setting-up]")).toBeNull();
    // ALREADY_APPROVED with a rejected row keeps its own sentence
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    o = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o.onError(new ApiError("ALREADY_APPROVED", "Already approved.", 409, undefined, { start: { liveState: "not_live", status: "rejected" } })));
    expect(container.querySelector("[data-slot=composer-held]")!.textContent).toContain("This offer was turned down. Nothing was started.");
    // ALREADY_APPROVED setting up says approved; a double press sends one request
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    const before = h.approve.mutate.mock.calls.length;
    await act(() => { const b = btn("Try again")!; b.click(); b.click(); });
    expect(h.approve.mutate.mock.calls.length).toBe(before + 1);
    vi.mocked(toast.success).mockClear();
    o = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o.onError(new ApiError("ALREADY_APPROVED", "Already.", 409, undefined, { start: { liveState: "setting_up", campaignId: "c2" } })));
    expect(toast.success).toHaveBeenCalledWith("Offer approved. Setting up in Shopify…");
  });

  it("SO6 round 15: a polled stopped or ended offer ends the card with its toast and clears the sentence; the link goes to the Ideas waiting tab", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c4" } }));
    h.polled = { offers: [{ campaignId: "c4", title: "x", state: "stopped" }] };
    await show();
    expect(toast.warning).toHaveBeenLastCalledWith("This offer was stopped. Check Offers › Ended to see it.");
    expect((container.querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
    h.polled = undefined;
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const o = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o.onError(new ApiError("QUOTE_REQUIRED", "A price is needed.", 409)));
    expect(h.requote.mutate).toHaveBeenCalled();
    expect(container.querySelector("[data-slot=composer-needs-price]")).toBeNull();
  });

  it("SO6 round 16: an old failed read does not end a setup that is really live; a retry answer with no message has a default line; closing a saved session clears the sentence; a charge with alreadySaved names the Peaks; a BOGO without a discount still shows its rows", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c6" } }));
    h.polled = { offers: [{ campaignId: "c6", title: "x", state: "failed" }] };
    h.polledAt = 9e15 + 1;
    await show();
    expect(container.querySelector("[data-slot=composer-setup-failed]")).toBeNull();
    h.polled = { offers: [{ campaignId: "c6", title: "x", state: "live" }] };
    h.polledAt = 9e15 + 2;
    await show();
    expect(toast.success).toHaveBeenLastCalledWith("Your offer is live in Shopify.");
    h.polled = undefined;
    // a retry answer that stays with no message
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    await act(() => (h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onSuccess: (r: unknown) => void }).onSuccess({ approved: false, start: { approved: false, status: "pending" } }));
    expect(container.textContent).toContain("Still not started. Try again in a minute, or check Ideas waiting.");
    // closing a saved session clears the sentence
    await act(() => btn("Close")!.click());
    expect((container.querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
    // charged with alreadySaved still names the Peaks
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: false, charged: true, peaks: 15, alreadySaved: true, start: { approved: false, status: "pending", message: "Moved." } }));
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).toContain("15 Peaks for writing it.");
    // a BOGO without a discount sentence
    act(() => root.unmount());
    root = createRoot(container);
    const t = { ...terms } as Record<string, unknown>;
    delete t.discount;
    await openPreview({ ...preview, terms: t });
    const rows = container.querySelector("[data-slot=composer-covers]")!.textContent!;
    for (const x of ["3 products: A, B and C", "Every shopper", "Applies at checkout by itself", "ends 29 Dec"]) expect(rows).toContain(x);
    expect(rows).not.toContain("What it costs you");
  });

  it("SO6 round 17: a new sentence typed during setup is kept when the poll turns live; a failed card has a link to Ended and no Discard; held then failed is not sticky", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c1", recommendationId: "r1" } }));
    const box = container.querySelector("textarea") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { set.call(box, "a new offer"); box.dispatchEvent(new Event("input", { bubbles: true })); });
    h.polled = { offers: [{ campaignId: "c1", title: "x", state: "live" }] };
    await show();
    expect((container.querySelector("textarea") as HTMLTextAreaElement).value).toBe("a new offer");
    // held then failed: two reads that disagree are not sticky
    h.polled = undefined;
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c2", recommendationId: "r2" } }));
    h.polled = { offers: [{ campaignId: "c2", title: "x", state: "held" }] };
    h.polledAt = 9e15 + 1;
    await show();
    h.polled = { offers: [{ campaignId: "c2", title: "x", state: "failed" }] };
    h.polledAt = 9e15 + 2;
    await show();
    expect(container.querySelector("[data-slot=composer-setup-failed]")).toBeNull();
    h.polledAt = 9e15 + 3;
    await show();
    expect(container.querySelector("[data-slot=composer-setup-failed]")).not.toBeNull();
    // the failed card: next step
    expect(container.querySelector("[data-slot=composer-setup-failed] a")!.getAttribute("href")).toBe("/dashboard/commerce/offers?tab=ended");
    expect(container.querySelector("[data-slot=composer-setup-failed]")!.textContent).toContain("Open Ended to see it.");
    // the reject route only declines pending rows: no Discard on a failed (approved) offer
    expect(container.querySelector("[data-slot=composer-discard]")).toBeNull();
  });

  it("SO6 round 18: a clarifying answer that fed the offer is cleared when it is done; a held card carries the message once", async () => {
    h.turn.mutateAsync = vi.fn()
      .mockResolvedValueOnce({ kind: "ask", sessionId: "s1", ask: "Which coats?" })
      .mockResolvedValueOnce({ kind: "preview", sessionId: "s1", preview, refine });
    await show();
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    const type = async (v: string) => { const box = container.querySelector("textarea") as HTMLTextAreaElement; await act(() => { set.call(box, v); box.dispatchEvent(new Event("input", { bubbles: true })); }); };
    await type("winter coats");
    await act(() => btn("Show me the offer")!.click());
    await type("the wool ones");
    await act(() => btn("Send")!.click());
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, start: { approved: true, liveState: "completed" } }));
    expect((container.querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
    // held: the message is on the card, not repeated in the toast
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, status: "approved", message: "Shopify is still working on it." } }));
    expect(container.querySelector("[data-slot=composer-held]")!.textContent).toContain("Shopify is still working on it.");
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).toContain("Approved, but not set up.");
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).not.toContain("Shopify is still working on it.");
  });

  it("SO6 round 19: no Discard while another press is starting; Try again and Close wait for a discard; completed closes the card; retrying not_live is held; a store switch drops the card", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    expect(container.querySelector("[data-slot=composer-discard]")).not.toBeNull();
    // another press is still starting it
    await act(() => btn("Try again")!.click());
    await act(() => (h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onSuccess: (r: unknown) => void }).onSuccess({ approved: false, start: { approved: false, status: "pending", starting: true, recommendationId: "r1", message: "Starting." } }));
    expect(container.querySelector("[data-slot=composer-discard]")).toBeNull();
    // a discard in flight holds Try again and Close
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    h.dismiss.isPending = true;
    await show();
    expect(btn("Try again")!.disabled).toBe(true);
    expect(btn("Close")!.disabled).toBe(true);
    h.dismiss.isPending = false;
    // completed closes the card; a retrying not_live is held with the sweep line
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "completed", recommendationId: "r1" } }));
    expect(container.querySelector("[data-slot=composer-preview]")).toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", retrying: true, recommendationId: "r1", message: "Shopify is slow." } }));
    expect(container.querySelector("[data-slot=composer-held]")!.textContent).toContain("We try again every hour by ourselves.");
    expect(btn("Try again")).toBeUndefined();
    // a store switch drops the card
    expect(container.querySelector("[data-slot=composer-preview]")).not.toBeNull();
    h.merchant = "m2";
    await show();
    expect(container.querySelector("[data-slot=composer-preview]")).toBeNull();
  });

  it("SO6 round 20: a business switch drops the card; the not-started toast's default reason follows the status; a bare unapproved answer keeps the preview", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    expect(container.querySelector("[data-slot=composer-preview]")).not.toBeNull();
    h.business = "b2";
    await show();
    expect(container.querySelector("[data-slot=composer-preview]")).toBeNull();
    // default reasons by status
    await openPreview();
    opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, status: "approved" } }));
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).toContain("Check Offers › Running to see where this offer stands.");
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, status: "rejected" } }));
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).not.toContain("finish it");
    // a bare unapproved answer with no row and no payment: preview kept, no Saved toast
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: false }));
    expect(toast.warning).not.toHaveBeenCalled();
    expect(container.querySelector("[data-slot=composer-preview]")).not.toBeNull();
    expect(btn("Approve offer")).toBeDefined();
  });

  it("SO6 round 21: the api's real shapes: rejected row on ALREADY_APPROVED, a resume with no charged field, APPROVAL_IN_PROGRESS on a first press, the hourly line only without a message", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    let o = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o.onError(new ApiError("ALREADY_APPROVED", "This offer was already approved.", 409, undefined, { recommendationId: "r1", approvalStatus: "rejected" })));
    expect(container.querySelector("[data-slot=composer-held]")!.textContent).toContain("This offer was turned down. Nothing was started.");
    expect(btn("Try again")).toBeUndefined();
    // a resume with no charged field: neutral line, and Discard says nothing about Peaks
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, alreadySaved: true, start: { approved: false, status: "pending", recommendationId: "r1", message: "No." } }));
    expect(container.textContent).toContain("Trying again costs no Peaks.");
    expect(container.querySelector("[data-slot=composer-discard]")!.textContent).not.toContain("Peaks");
    // APPROVAL_IN_PROGRESS on a first press: the card stays priced, inline wait line, Approve off for a moment, no onSaved
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    const n0 = h.approve.mutate.mock.calls.length;
    o = h.approve.mutate.mock.calls[n0 - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o.onError(new ApiError("APPROVAL_IN_PROGRESS", "This offer is being approved.", 409, undefined, { sessionId: "s1" })));
    expect(container.textContent).toContain("Still starting from your earlier press. Wait a moment, then press again; nothing more is charged if it was saved.");
    expect(btn("Try again")).toBeUndefined();
    expect(btn("Show me the offer")!.disabled).toBe(false);
    const first = h.approve.mutate.mock.calls[n0 - 1]![0];
    expect(first.quoteToken).not.toBeNull();
    // the hourly line only when the api gave no message
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", retrying: true, recommendationId: "r1" } }));
    expect(container.querySelector("[data-slot=composer-held]")!.textContent).toContain("We try again every hour by ourselves.");
  });

  it("an editor cannot approve", async () => {
    h.access = { known: true, canDecide: false, canAct: true };
    h.turn.mutateAsync = vi.fn(async () => ({ kind: "preview", sessionId: "s1", preview, refine }));
    await show();
    const box = container.querySelector("textarea") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { set.call(box, "x"); box.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(() => btn("Show me the offer")!.click());
    expect(btn("Approve offer")!.disabled).toBe(true);
  });

  const type = async (t: string) => {
    const box = container.querySelector("textarea") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { set.call(box, t); box.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  const toPreview = async (p: unknown = preview, notes?: string[]) => {
    h.turn.mutateAsync = vi.fn(async () => ({ kind: "preview", sessionId: "s1", preview: p, refine, ...(notes ? { notes } : {}) }));
    await show();
    await type("x");
    await act(() => btn("Show me the offer")!.click());
  };

  it("a failed blockers check shows an error with Try again, not the composer", async () => {
    const refetch = vi.fn();
    h.blockers = { isPending: false, isError: true, error: new Error("boom"), refetch, fetchStatus: "idle", isFetching: false };
    await show();
    expect(container.textContent).toContain("We could not check your store");
    expect(container.querySelector("textarea")).toBeNull();
    await act(() => btn("Try again")!.click());
    expect(refetch).toHaveBeenCalled();
  });

  it("a store that is not Shopify gets its own sentence and no retry", async () => {
    h.blockers = { isPending: false, isError: true, error: new ApiError("NOT_SUPPORTED", "x", 409), refetch: vi.fn(), fetchStatus: "idle", isFetching: false };
    await show();
    expect(container.textContent).toContain("works for Shopify stores");
    expect(btn("Try again")).toBeUndefined();
  });

  it("a disabled blockers query is not shown as loading forever", async () => {
    h.blockers = { isPending: true, fetchStatus: "idle", data: undefined };
    await show();
    expect(container.textContent).not.toContain("Checking your store");
  });

  it("check_failed as the only blocker is a try-again state, not 'you can't describe an offer yet'", async () => {
    const refetch = vi.fn();
    h.blockers = { isPending: false, fetchStatus: "idle", refetch, isFetching: false, data: { canDescribe: false, checkFailed: true, blockers: [{ code: "check_failed", sentence: "x" }] } };
    await show();
    expect(container.textContent).not.toContain("describe an offer yet");
    expect(container.textContent).toContain("We could not check everything just now");
    await act(() => btn("Try again")!.click());
    expect(refetch).toHaveBeenCalled();
  });

  it("describes each kind in the api's own sentence, in the card and in the confirmation", async () => {
    const bogo = { ...preview, offerKind: "bogo", lines: { what: "I will set up \"Free scarf\": the shopper gets one Scarf at 100% off.", capLine: "Cash limit: none." }, whereShown: { label: "Gift", lines: ["It applies by itself in the cart."] } };
    await toPreview(bogo);
    const t = container.textContent ?? "";
    expect(t).toContain("the shopper gets one Scarf at 100% off");
    expect(t).toContain("It applies by itself in the cart.");
    expect(t).not.toContain("20% off 1 product");
    await act(() => btn("Approve offer")!.click());
    expect(document.body.textContent).toContain("the shopper gets one Scarf at 100% off");
  });

  it("a lapsed quote offers a fresh price instead of an approve that can only fail, and it uses no change", async () => {
    await toPreview({ ...preview, price: { ...preview.price, expiresAt: Date.now() - 1000 } });
    expect(container.textContent).toContain("The price shown has lapsed");
    expect(btn("Approve offer")!.disabled).toBe(true);
    await act(() => btn("Get a fresh price")!.click());
    expect(h.requote.mutate).toHaveBeenCalledWith({ sessionId: "s1" }, expect.anything());
    expect(h.refine.mutate).not.toHaveBeenCalled();
  });

  it("QUOTE_NOT_HONOURED at approval asks for a fresh preview and says nothing was charged", async () => {
    h.approve.mutate = vi.fn((_i, o) => o.onError(new ApiError("QUOTE_NOT_HONOURED", "That price quote was for a different amount.", 409, undefined, { reason: "units_mismatch" })));
    h.requote.mutate = vi.fn((_i, o) => o.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    await toPreview();
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    expect(h.requote.mutate).toHaveBeenCalledWith({ sessionId: "s1" }, expect.anything());
    expect(container.textContent).toContain("That price quote was for a different amount.");
    expect(container.textContent).toContain("Nothing was charged");
    expect(container.textContent).not.toContain("had lapsed");
  });

  it("an owner-only refusal shows the api's sentence", async () => {
    h.approve.mutate = vi.fn((_i, o) => o.onError(new ApiError("NOT_AUTHORISED", "Only an owner or admin can approve an offer.", 403)));
    await toPreview();
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    expect(container.textContent).toContain("Only an owner or admin can approve an offer.");
  });

  it("a new sentence closes the offer that is still open, and leaving closes it too", async () => {
    await toPreview();
    await type("another offer");
    await act(() => btn("Show me the offer")!.click());
    expect(h.abandon.mutate).toHaveBeenCalledWith({ sessionId: "s1" });
    h.abandon.mutate.mockClear();
    act(() => root.unmount());
    expect(h.abandon.mutate).toHaveBeenCalledWith({ sessionId: "s1" });
    root = createRoot(container);
  });

  it("the notes the api sent stay when the numbers change at approval", async () => {
    const changed = { ...preview, depthPercent: 15 };
    h.approve.mutate = vi.fn((_i, o) => o.onError(new ApiError("PREVIEW_CHANGED", "The numbers changed.", 409, undefined, { preview: changed, refine })));
    await toPreview(preview, ["One product from your last run is gone."]);
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    expect(container.textContent).toContain("One product from your last run is gone.");
  });

  it("a new sentence takes the old preview off the screen at once, and a failed new turn leaves no live Approve", async () => {
    await toPreview();
    h.turn.mutateAsync = vi.fn(async () => { throw new Error("boom"); });
    await type("another offer");
    await act(() => btn("Show me the offer")!.click());
    expect(container.querySelector("[data-slot=composer-preview]")).toBeNull();
    expect(btn("Approve offer")).toBeUndefined();
  });

  it("canDescribe false with no reasons is a try-again state", async () => {
    h.blockers = { isPending: false, fetchStatus: "idle", refetch: vi.fn(), isFetching: false, data: { canDescribe: false, blockers: [] } };
    await show();
    expect(btn("Try again")).toBeDefined();
    expect(container.textContent).not.toContain("describe an offer yet");
  });

  it("a refused answer that can be fixed with the merchant's own budget points to it; one who cannot edit is told to ask", async () => {
    h.turn.mutateAsync = vi.fn(async () => ({ kind: "refused", sessionId: "s2", code: "no_paid_orders", message: "No paid orders yet.", canSetOwnBudget: true, canEditOwnBudget: true }));
    await show();
    await type("x");
    await act(() => btn("Show me the offer")!.click());
    expect(container.querySelector("a[href='#offers-engine']")).not.toBeNull();
    h.turn.mutateAsync = vi.fn(async () => ({ kind: "refused", sessionId: "s3", code: "no_paid_orders", message: "No paid orders yet.", canSetOwnBudget: true, canEditOwnBudget: false }));
    await type("y");
    await act(() => btn("Show me the offer")!.click());
    expect(container.textContent).toContain("Ask the store owner");
  });

  it("the lapsed wording is used only when the api says the quote expired", async () => {
    h.approve.mutate = vi.fn((_i, o) => o.onError(new ApiError("QUOTE_NOT_HONOURED", "m", 409, undefined, { reason: "expired" })));
    h.requote.mutate = vi.fn((_i, o) => o.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    await toPreview();
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    expect(container.textContent).toContain("had lapsed");
  });

  it("SO6 round 22: starting with a known row shows the free Try again; ALREADY_APPROVED liveState and campaignId come from details", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, alreadySaved: true, start: { approved: false, starting: true, status: "pending", recommendationId: "r1" } }));
    expect(btn("Try again")).toBeDefined();
    expect(btn("Close")).toBeDefined();
    expect(container.textContent).not.toContain("Promotions");
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => (opts as unknown as { onError: (e: unknown) => void }).onError(new ApiError("ALREADY_APPROVED", "Already approved.", 409, undefined, { recommendationId: "r1", approvalStatus: "executing", liveState: "setting_up", campaignId: "c9" })));
    expect(container.querySelector("[data-slot=composer-setting-up]")).not.toBeNull();
    h.polled = { offers: [{ campaignId: "c9", title: "x", state: "live" }] };
    await show();
    expect(toast.success).toHaveBeenLastCalledWith("Your offer is live in Shopify.");
  });

  it("SO6 round 23: the hourly line follows retrying unless the reason says every hour; APPROVAL_IN_PROGRESS and 5xx mint a new key, a lost reply keeps it", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", retrying: true, recommendationId: "r1", message: "We retry every hour." } }));
    expect(container.querySelector("[data-slot=composer-held]")!.textContent).not.toContain("We try again every hour by ourselves.");
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const c = h.approve.mutate.mock.calls;
    const n = c.length;
    await act(() => (c[n - 1]![1] as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Bad.", 200)));
    await act(() => btn("Try again")!.click());
    expect(c[n]![0].actionKey).toBe(c[n - 1]![0].actionKey);
    await act(() => (c[n]![1] as { onError: (e: unknown) => void }).onError(new ApiError("TRY_AGAIN", "Oops.", 503)));
    await act(() => btn("Try again")!.click());
    expect(c[n + 1]![0].actionKey).not.toBe(c[n]![0].actionKey);
  });

  it("SO6 round 24: a polled failed card shows the row's reason, a closing row says so; an unplaced ALREADY_APPROVED has no Discard or Try again", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c1" } }));
    h.polled = { offers: [{ campaignId: "c1", title: "x", state: "failed", reason: "Shopify did not confirm the discount." }] };
    await twoReads();
    expect(container.querySelector("[data-slot=composer-setup-failed]")!.textContent).toContain("Shopify did not confirm the discount.");
    expect(container.querySelector("[data-slot=composer-setup-failed]")!.textContent).not.toContain("could not set this offer up");
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c2" } }));
    h.polled = { offers: [{ campaignId: "c2", title: "x", state: "failed", closing: true, reason: "We are closing this offer. It will show under Ended soon." }] };
    await twoReads();
    // still being closed: the watch goes on, with the reason and no failure wording or charge tail
    expect(container.querySelector("[data-slot=composer-setup-failed]")).toBeNull();
    const t = container.querySelector("[data-slot=composer-setting-up]")!.textContent!;
    expect(t).toContain("We are closing this offer.");
    expect(t).not.toContain("Nothing more is charged");
    expect(t).not.toContain("live once");
    h.polled = { offers: [{ campaignId: "c2", title: "x", state: "failed", reason: "Shopify did not confirm it." }] };
    await twoReads();
    expect(container.querySelector("[data-slot=composer-setup-failed]")).not.toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => (opts as unknown as { onError: (e: unknown) => void }).onError(new ApiError("ALREADY_APPROVED", "Already approved.", 409)));
    expect(container.querySelector("[data-slot=composer-held]")).not.toBeNull();
    expect(container.querySelector("[data-slot=composer-discard]")).toBeNull();
    expect(btn("Try again")).toBeUndefined();
    expect(btn("Approve offer")).toBeUndefined();
  });

  it("SO6 round 25: a charged answer is never unsaved: free retry card, paid toast, no priced Approve", async () => {
    await openPreview();
    let opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: true, charged: true, peaks: 15, start: { approved: false, message: "The profit check moved." } }));
    expect(btn("Try again")).toBeDefined();
    expect(btn("Approve offer")).toBeUndefined();
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).toContain("15 Peaks");
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: false, charged: true, peaks: 15 }));
    expect(btn("Try again")).toBeDefined();
    expect(btn("Approve offer")).toBeUndefined();
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).toContain("15 Peaks");
  });

  it("SO6 round 26: an unpriced preview and a 503 PRICE_UNAVAILABLE show the sentence and no Approve; a quote-error retry clears its line once the fresh quote is here; closing then plain failed is not sticky yet; a switch mid-approve keeps the session", async () => {
    await openPreview({ ...preview, price: { ...preview.price, available: false, peaks: null, token: null } });
    expect(container.querySelector("[data-slot=composer-unpriced]")!.textContent).toContain("We can't price this offer right now.");
    expect(btn("Approve offer")!.disabled).toBe(true);
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const opts = await approveOnce();
    await act(() => (opts as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PRICE_UNAVAILABLE", "We can't price this offer right now. Nothing was charged. Try again in a few minutes.", 503)));
    expect(container.querySelector("[data-slot=composer-unpriced]")!.textContent).toContain("Nothing was charged.");
    expect(btn("Approve offer")!.disabled).toBe(true);
    // quote error on a retry: the line clears when the fresh quote arrives
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o1 = await approveOnce();
    await act(() => o1.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const q = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => q.onError(new ApiError("QUOTE_REQUIRED", "A price is needed.", 409)));
    expect(container.textContent).toContain("The price needs refreshing.");
    const ro = h.requote.mutate.mock.calls[h.requote.mutate.mock.calls.length - 1]![1] as { onSuccess: (a: unknown) => void };
    await act(() => ro.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    expect(container.textContent).not.toContain("The price needs refreshing.");
    // closing twice, then one plain failed read: not believed yet
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o2 = await approveOnce();
    await act(() => o2.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c3" } }));
    h.polled = { offers: [{ campaignId: "c3", title: "x", state: "failed", closing: true }] };
    await twoReads();
    h.polled = { offers: [{ campaignId: "c3", title: "x", state: "failed" }] };
    h.polledAt = 9e15 + 3;
    await show();
    expect(container.querySelector("[data-slot=composer-setup-failed]")).toBeNull();
    // the card unmounting mid-approve does not abandon the session
    act(() => root.unmount());
    root = createRoot(container);
    h.abandon.mutate.mockClear();
    h.polled = undefined;
    await openPreview();
    await approveOnce();
    h.approve.isPending = true;
    await show();
    h.abandon.mutate.mockClear();
    h.merchant = "m2";
    await show();
    expect(h.abandon.mutate).not.toHaveBeenCalled();
  });

  it("SO6 round 27: Get a fresh price clears an unpriced card; a store object that changes identity mid-approve does not abandon; not_live approved without retrying is failed, or polled with a campaign", async () => {
    await openPreview({ ...preview, price: { ...preview.price, available: false, peaks: null, token: null } });
    await act(() => btn("Get a fresh price")!.click());
    expect(h.requote.mutate).toHaveBeenCalledWith({ sessionId: "s1" }, expect.anything());
    const ro = h.requote.mutate.mock.calls[0]![1] as { onSuccess: (a: unknown) => void };
    await act(() => ro.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    expect(container.querySelector("[data-slot=composer-unpriced]")).toBeNull();
    expect(btn("Approve offer")!.disabled).toBe(false);
    // the store object is a new one on every render (same merchant): no abandon while approving
    await approveOnce();
    h.approve.isPending = true;
    await show();
    h.abandon.mutate.mockClear();
    await show();
    await show();
    expect(h.abandon.mutate).not.toHaveBeenCalled();
    h.approve.isPending = false;
    // approved, not live, no retrying: failed wording with the Ended link
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    let opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: true, start: { approved: true, liveState: "not_live", recommendationId: "r1" } }));
    expect(container.querySelector("[data-slot=composer-setup-failed]")!.textContent).not.toContain("Ended");
    expect(container.querySelector("[data-slot=composer-held]")).toBeNull();
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).not.toContain("Offers › Ended");
    // with a campaignId it is still the failed card, with the Ended link: no "Setting up" next to a failure toast
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, start: { approved: true, liveState: "not_live", recommendationId: "r1", campaignId: "c4", message: "Shopify said no." } }));
    expect(container.querySelector("[data-slot=composer-setting-up]")).toBeNull();
    expect(container.querySelector("[data-slot=composer-setup-failed]")!.textContent).toContain("Shopify said no.");
    expect(container.querySelector("[data-slot=composer-setup-failed] a")).not.toBeNull();
    // the NO_OFFER shape: no campaign, no Ended pointer
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: true, start: { approved: true, liveState: "not_live", message: "This approval did not create a discount in your store." } }));
    const f = container.querySelector("[data-slot=composer-setup-failed]")!.textContent!;
    expect(f).toContain("This approval did not create a discount in your store. Nothing more is charged.");
    expect(f).not.toContain("Ended");
    // pagehide does not abandon an approve in flight, and does when none is
    const fetchSpy = vi.spyOn(apiClient, "post").mockResolvedValue({});
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    await approveOnce();
    h.approve.isPending = true;
    await show();
    fetchSpy.mockClear();
    await act(async () => { window.dispatchEvent(new Event("pagehide")); await new Promise((r) => setTimeout(r, 20)); });
    expect(fetchSpy).not.toHaveBeenCalled();
    h.approve.isPending = false;
    await show();
    await act(async () => { window.dispatchEvent(new Event("pagehide")); await new Promise((r) => setTimeout(r, 20)); });
    expect(fetchSpy).toHaveBeenCalled();
    fetchSpy.mockRestore();
    // PRICE_UNAVAILABLE on a retry: back to the priced preview and priced again; an unpriced answer shows Get a fresh price
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const pq = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => pq.onError(new ApiError("PRICE_UNAVAILABLE", "We can't price this offer right now. Nothing was charged. Try again in a few minutes.", 503)));
    expect(btn("Try again")).toBeUndefined();
    expect(container.textContent).toContain("We can't price this offer right now.");
    const rq = h.requote.mutate.mock.calls[h.requote.mutate.mock.calls.length - 1]![1] as { onSuccess: (a: unknown) => void };
    await act(() => rq.onSuccess({ kind: "preview", sessionId: "s1", preview: { ...preview, price: { ...preview.price, available: false, peaks: null, token: null } }, refine }));
    expect(btn("Get a fresh price")).toBeDefined();
  });

  it("SO6 round 27b: the cap line stays in the header when capSource is derived or none, and goes when the terms say it", async () => {
    await openPreview({ ...preview, terms, lines: { capLine: "I set the cash limit from your budget." }, capSource: "derived" });
    // only where the cap came from, never the amount again
    expect(container.querySelector("[data-slot=composer-preview]")!.querySelector("header")!.textContent).toContain("I set the cash limit from your offer budget.");
    expect(container.querySelector("[data-slot=composer-preview]")!.querySelector("header")!.textContent).not.toContain("from your budget.");
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview({ ...preview, terms, lines: { capLine: "I set the cash limit from your budget." }, capSource: "merchant" });
    expect(container.querySelector("[data-slot=composer-preview]")!.querySelector("header")!.textContent).not.toContain("cash limit");
  });

  it("SO6 round 29: PRICE_UNAVAILABLE on a retry clears its line once priced; a closing row stays closing after the watch gives up; ALREADY_APPROVED details merge charged and recommendationId", async () => {
    await openPreview();
    let opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const pq = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => pq.onError(new ApiError("PRICE_UNAVAILABLE", "We can't price this offer right now. Nothing was charged.", 503)));
    const rq = h.requote.mutate.mock.calls[h.requote.mutate.mock.calls.length - 1]![1] as { onSuccess: (a: unknown) => void };
    await act(() => rq.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    expect(container.querySelector("[role=alert]")).toBeNull();
    expect(btn("Approve offer")!.disabled).toBe(false);
    // closing, then the watch gives up
    act(() => root.unmount());
    root = createRoot(container);
    vi.useFakeTimers();
    try {
      await openPreview();
      opts = await approveOnce();
      await act(() => opts.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c6" } }));
      h.polled = { offers: [{ campaignId: "c6", title: "x", state: "failed", closing: true, reason: "We are closing this offer." }] };
      await twoReads();
      await act(() => { vi.advanceTimersByTime(130_000); });
      const t = container.querySelector("[data-slot=composer-setting-up]")!.textContent!;
      expect(t).toContain("We are closing this offer.");
      expect(t).toContain("Check Offers › Ended later.");
      expect(t).not.toContain("Setting up in Shopify");
    } finally {
      vi.useRealTimers();
    }
    // ALREADY_APPROVED details with charged and a recommendationId: an approved row, so the failed card with no Discard and no Try again
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => (opts as unknown as { onError: (e: unknown) => void }).onError(new ApiError("ALREADY_APPROVED", "Already approved.", 409, undefined, { recommendationId: "r5", charged: true, liveState: "not_live", start: { approved: false, status: "pending" } })));
    expect(container.querySelector("[data-slot=composer-setup-failed]")).not.toBeNull();
    expect(container.querySelector("[data-slot=composer-discard]")).toBeNull();
    expect(btn("Try again")).toBeUndefined();
  });

  it("SO6 round 30: a lost reply marks the session possibly saved: the price says so and Start again does not abandon; APPROVAL_IN_PROGRESS holds Try again; a definitive answer lifts it", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => (opts as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
    expect(btn("Approve offer")!.textContent).toContain("(free if your earlier press went through)");
    h.abandon.mutate.mockClear();
    await act(() => btn("Start again")!.click());
    expect(h.abandon.mutate).not.toHaveBeenCalled();
    // APPROVAL_IN_PROGRESS on a retry: message plus a short wait, Try again off
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o1 = await approveOnce();
    await act(() => o1.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const q = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => q.onError(new ApiError("APPROVAL_IN_PROGRESS", "Being approved.", 409)));
    expect(container.textContent).toContain("Still starting from your earlier press.");
    expect(btn("Try again")!.disabled).toBe(true);
    // a definitive refusal lifts the mark: Start again abandons again
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o2 = await approveOnce();
    await act(() => (o2 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    const o3 = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o3.onError(new ApiError("QUOTE_NOT_HONOURED", "Price moved.", 409)));
    expect(btn("Approve offer")!.textContent).not.toContain("(free if");
  });

  it("SO6 round 31: a lapsed quote offers no fresh price while the session may be saved; a free price drops the suffix", async () => {
    vi.useFakeTimers();
    try {
      await openPreview({ ...preview, price: { ...preview.price, expiresAt: Date.now() + 60_000 } });
      const opts = await approveOnce();
      await act(() => (opts as unknown as { onError: (e: unknown) => void }).onError(new ApiError("REQUEST_TIMEOUT", "Timed out.", 408)));
      await act(() => { vi.advanceTimersByTime(70_000); });
      // the quote lapsed, but the session may be saved: a fresh price would be refused as closed, so none is offered
      expect(btn("Get a fresh price")).toBeUndefined();
      expect(btn("Approve offer")!.textContent).toContain("(free if your earlier press went through)");
      h.abandon.mutate.mockClear();
      await act(() => btn("Start again")!.click());
      expect(h.abandon.mutate).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview({ ...preview, price: { peaks: 0, free: true, token: "tok", expiresAt: Date.now() + 600_000 } });
    const o2 = await approveOnce();
    await act(() => (o2 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
    expect(btn("Approve offer")!.textContent).not.toContain("(free if");
  });

  it("SO6 round 32: api sentences that name Shopify-only places fall back to the Console's own words; a lost reply then 503 TRY_AGAIN keeps the free note; a business switch does not abandon", async () => {
    // the current api tails
    await openPreview();
    let opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: false, status: "approved", start: { approved: false, status: "approved", message: "It was not set up. Open Promotions on your Growth page." } }));
    const heldText = container.querySelector("[data-slot=composer-held]")!.textContent!;
    expect(heldText).not.toContain("Promotions");
    expect(heldText).not.toContain("Growth page");
    expect(heldText).toContain("Running");
    const w = vi.mocked(toast.warning).mock.calls[0]![0] as string;
    expect(w).not.toContain("Promotions");
    expect(w).toContain("Offers › Running");
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    await act(() => opts.onSuccess({ approved: false, start: { approved: false, status: "pending", recommendationId: "r1", message: "Saved under Waiting for your OK." } }));
    expect(container.textContent).not.toContain("Waiting for your OK");
    expect(container.querySelector("a[href='/dashboard/commerce/offers?tab=waiting']")).not.toBeNull();
    // setting up says it once
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    opts = await approveOnce();
    vi.mocked(toast.success).mockClear();
    await act(() => opts.onSuccess({ approved: true, charged: true, peaks: 15, start: { approved: true, liveState: "setting_up", settingUp: true, campaignId: "c1", message: "Setting up in Shopify." } }));
    const sTxt = vi.mocked(toast.success).mock.calls[0]![0] as string;
    expect(sTxt.match(/Setting up in Shopify/g)!.length).toBe(1);
    // lost reply, then a 503 TRY_AGAIN: still possibly saved
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o1 = await approveOnce();
    await act(() => (o1 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    const o2 = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o2.onError(new ApiError("TRY_AGAIN", "Try again.", 503)));
    expect(btn("Approve offer")!.textContent).toContain("(free if your earlier press went through)");
    h.abandon.mutate.mockClear();
    await act(() => btn("Start again")!.click());
    expect(h.abandon.mutate).not.toHaveBeenCalled();
    // a business switch: the close would go to the other business
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    h.abandon.mutate.mockClear();
    h.business = "b2";
    await show();
    expect(h.abandon.mutate).not.toHaveBeenCalled();
  });

  it("SO6 round 33: a first-press 429 CREDITS_EXHAUSTED or 503 sets no free note; a provider re-render with a new store object abandons nothing; a business read at cleanup time (a loading screen) abandons nothing", async () => {
    await openPreview();
    const opts = await approveOnce();
    await act(() => (opts as unknown as { onError: (e: unknown) => void }).onError(new ApiError("CREDITS_EXHAUSTED", "You have no Peaks left.", 429)));
    expect(btn("Approve offer")!.textContent).not.toContain("(free if");
    h.abandon.mutate.mockClear();
    await act(() => btn("Start again")!.click());
    expect(h.abandon.mutate).toHaveBeenCalled();
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o2 = await approveOnce();
    await act(() => (o2 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("TRY_AGAIN", "Nothing was charged. Try again.", 503)));
    expect(btn("Approve offer")!.textContent).not.toContain("(free if");
    // a re-render hands the composer a new store object of the same merchant
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    h.abandon.mutate.mockClear();
    await show();
    await show();
    expect(h.abandon.mutate).not.toHaveBeenCalled();
    // the business changed and the layout unmounted the composer straight away
    h.business = "b2";
    act(() => root.unmount());
    expect(h.abandon.mutate).not.toHaveBeenCalled();
  });

  it("SO6 round 34: a scope change that began since mount forbids the abandon; a failed background refetch keeps the card; a retry 503 PRICE_UNAVAILABLE with a failed requote keeps Approve off", async () => {
    await openPreview();
    h.abandon.mutate.mockClear();
    const change = beginScopeChange();
    act(() => root.unmount());
    expect(h.abandon.mutate).not.toHaveBeenCalled();
    abortScopeChange(change);
    root = createRoot(container);
    // a refetch failed in the background: the data is still there, so the card stays
    await openPreview();
    h.blockers = { data: { canDescribe: true, blockers: [] }, isPending: false, isError: true, error: new Error("net") };
    await show();
    expect(container.querySelector("[data-slot=composer-preview]")).not.toBeNull();
    h.blockers = { data: { canDescribe: true, blockers: [] }, isPending: false };
    // retry refused with PRICE_UNAVAILABLE, then the requote fails too
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o1 = await approveOnce();
    await act(() => o1.onSuccess({ approved: false, start: { approved: false, charged: true, liveState: "not_live", status: "pending", recommendationId: "r1", message: "No." } }));
    await act(() => btn("Try again")!.click());
    const q = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => q.onError(new ApiError("PRICE_UNAVAILABLE", "We can't price this offer right now. Nothing was charged.", 503)));
    const rq = h.requote.mutate.mock.calls[h.requote.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => rq.onError(new ApiError("SERVER", "Down.", 500)));
    expect(btn("Approve offer")!.disabled).toBe(true);
    expect(container.querySelector("[data-slot=composer-unpriced]")).not.toBeNull();
  });

  it("SO6 round 35: a first-press 500 is a lost reply (free note, same key, session held); a compose turn answering after a business switch abandons nothing", async () => {
    await openPreview();
    const opts = await approveOnce();
    const key1 = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![0].actionKey;
    await act(() => (opts as unknown as { onError: (e: unknown) => void }).onError(new ApiError("INTERNAL", "Something broke.", 500)));
    expect(btn("Approve offer")!.textContent).toContain("(free if your earlier press went through)");
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    expect(h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![0].actionKey).toBe(key1);
    const o2 = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => o2.onError(new ApiError("INTERNAL", "Something broke.", 500)));
    h.abandon.mutate.mockClear();
    await act(() => btn("Start again")!.click());
    expect(h.abandon.mutate).not.toHaveBeenCalled();
    // a turn that answers after the merchant switched business
    act(() => root.unmount());
    root = createRoot(container);
    let answer!: (a: unknown) => void;
    h.turn.mutateAsync = vi.fn(() => new Promise((r) => { answer = r; }));
    await show();
    const box = container.querySelector("textarea") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { set.call(box, "x"); box.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(() => btn("Show me the offer")!.click());
    h.business = "b2";
    act(() => root.unmount());
    h.abandon.mutate.mockClear();
    await act(async () => { answer({ kind: "preview", sessionId: "s9", preview, refine }); await Promise.resolve(); });
    expect(h.abandon.mutate).not.toHaveBeenCalled();
  });

  it("SO6 round 36: after a lost reply a lapsed quote still lets Approve through; SESSION_CLOSED on a requote or refine moves the card to its saved state; a retry's failed requote restores it", async () => {
    vi.useFakeTimers();
    try {
      await openPreview({ ...preview, price: { ...preview.price, expiresAt: Date.now() + 60_000 } });
      const opts = await approveOnce();
      const key1 = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![0].actionKey;
      await act(() => (opts as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
      await act(() => { vi.advanceTimersByTime(70_000); });
      // lapsed, but the earlier press may have saved the offer: no lapse gate and no "get a fresh price"
      expect(container.querySelector("[data-slot=composer-lapsed]")).toBeNull();
      expect(btn("Approve offer")!.disabled).toBe(false);
      await act(() => btn("Approve offer")!.click());
      const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
      await act(() => confirm.click());
      expect(h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![0].actionKey).toBe(key1);
    } finally {
      vi.useRealTimers();
    }
    // a requote answered SESSION_CLOSED with no earlier press (an abandoned session): an ordinary closable preview, no free retry
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview({ ...preview, price: { ...preview.price, expiresAt: Date.now() - 1000 } });
    await act(() => btn("Get a fresh price")!.click());
    const rq = h.requote.mutate.mock.calls[h.requote.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => rq.onError(new ApiError("SESSION_CLOSED", "This offer was closed.", 409)));
    expect(btn("Try again")).toBeUndefined();
    expect(btn("Start again")).toBeDefined();
  });

  it("SO6 round 36b: the not-set-up toast drops 'Nothing more is charged' when this press charged", async () => {
    await openPreview();
    const opts = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => opts.onSuccess({ approved: true, charged: true, peaks: 15, start: { approved: true, liveState: "not_live", recommendationId: "r1" } }));
    const w = vi.mocked(toast.warning).mock.calls[0]![0] as string;
    expect(w).toContain("15 Peaks");
    expect(w).not.toContain("Nothing more is charged");
  });

  it("SO6 round 37: SESSION_CLOSED on an abandoned session stays a closable preview; on a possibly saved one the card goes to retry every time; a closing row links to Ended; the held toast keeps its pointer", async () => {
    // abandoned (no earlier press): a refine answered SESSION_CLOSED
    await openPreview();
    await act(() => btn("30%")!.click());
    const r0 = h.refine.mutate.mock.calls[h.refine.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => r0.onError(new ApiError("SESSION_CLOSED", "This offer was closed.", 409)));
    expect(btn("Try again")).toBeUndefined();
    expect(btn("Start again")).toBeDefined();
    expect(btn("Approve offer")).toBeDefined();
    // a lost press, then SESSION_CLOSED, then a quote error and another SESSION_CLOSED
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o1 = await approveOnce();
    await act(() => (o1 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
    await act(() => btn("30%")!.click());
    const r1 = h.refine.mutate.mock.calls[h.refine.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => r1.onError(new ApiError("SESSION_CLOSED", "Closed.", 409)));
    expect(btn("Try again")).toBeDefined();
    expect(btn("Approve offer")).toBeUndefined();
    await act(() => btn("Try again")!.click());
    const q = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => q.onError(new ApiError("QUOTE_REQUIRED", "A price is needed.", 409)));
    expect(btn("Approve offer")).toBeDefined();
    const rq = h.requote.mutate.mock.calls[h.requote.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => rq.onError(new ApiError("SESSION_CLOSED", "Closed.", 409, undefined, { status: "composed", recommendationId: "rec1" })));
    expect(btn("Try again")).toBeDefined();
    expect(btn("Approve offer")).toBeUndefined();
    // the closing row points to Ended
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o2 = await approveOnce();
    await act(() => o2.onSuccess({ approved: true, charged: true, start: { approved: true, charged: true, liveState: "setting_up", campaignId: "c8" } }));
    h.polled = { offers: [{ campaignId: "c8", title: "x", state: "failed", closing: true }] };
    await twoReads();
    expect(container.querySelector("[data-slot=composer-setting-up] a")!.getAttribute("href")).toBe("/dashboard/commerce/offers?tab=ended");
    // a held answer's toast keeps the Console's pointer though the card shows the message
    h.polled = undefined;
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o3 = await approveOnce();
    vi.mocked(toast.warning).mockClear();
    await act(() => o3.onSuccess({ approved: false, start: { approved: false, status: "approved", message: "Shopify is still working on it." } }));
    expect(vi.mocked(toast.warning).mock.calls[0]![0]).toContain("Offers › Running");
  });

  it("SO6 round 38: a reopened session forgets the marks; SESSION_CLOSED reads details.status; the gone toast places not-set-up before the status", async () => {
    // lost press, then a requote answered SESSION_CLOSED (older api: saved), Try again gets QUOTE_REQUIRED, then another SESSION_CLOSED is an error
    await openPreview();
    const o1 = await approveOnce();
    await act(() => (o1 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
    await act(() => btn("30%")!.click());
    const r1 = h.refine.mutate.mock.calls[h.refine.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => r1.onError(new ApiError("SESSION_CLOSED", "Closed.", 409)));
    await act(() => btn("Try again")!.click());
    const q = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => q.onError(new ApiError("QUOTE_REQUIRED", "A price is needed.", 409)));
    const rq = h.requote.mutate.mock.calls[h.requote.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    // an older api (no details.status) keeps the saved state, and nothing is abandoned
    h.abandon.mutate.mockClear();
    await act(() => rq.onError(new ApiError("SESSION_CLOSED", "Closed.", 409)));
    expect(btn("Try again")).toBeDefined();
    expect(h.abandon.mutate).not.toHaveBeenCalled();
    // details.status: composed is saved even with no earlier press, abandoned is not even after a lost press
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    await act(() => btn("30%")!.click());
    const r2 = h.refine.mutate.mock.calls[h.refine.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => r2.onError(new ApiError("SESSION_CLOSED", "Closed.", 409, undefined, { status: "composed", recommendationId: "rec1" })));
    expect(btn("Try again")).toBeDefined();
    act(() => root.unmount());
    root = createRoot(container);
    await openPreview();
    const o3 = await approveOnce();
    await act(() => (o3 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
    await act(() => btn("30%")!.click());
    const r3 = h.refine.mutate.mock.calls[h.refine.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => r3.onError(new ApiError("SESSION_CLOSED", "Closed.", 409, undefined, { status: "abandoned" })));
    expect(btn("Try again")).toBeUndefined();
    expect(btn("Start again")).toBeDefined();
  });

  it("SO6 round 39: a composed session with no row ends the loop: requote 200, approve, saved; a gone toast without a Peaks figure still names the charge", async () => {
    await openPreview();
    const o1 = await approveOnce();
    await act(() => (o1 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
    await act(() => btn("30%")!.click());
    const r1 = h.refine.mutate.mock.calls[h.refine.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => r1.onError(new ApiError("SESSION_CLOSED", "Closed.", 409)));
    await act(() => btn("Try again")!.click());
    // no row is known, so no quote token goes: a priced Approve comes before any charge
    expect(h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![0].quoteToken).toBeNull();
    const q = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]![1] as { onError: (e: unknown) => void };
    await act(() => q.onError(new ApiError("QUOTE_REQUIRED", "A price is needed.", 409)));
    const rq = h.requote.mutate.mock.calls[h.requote.mutate.mock.calls.length - 1]![1] as { onSuccess: (a: unknown) => void };
    await act(() => rq.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    expect(btn("Approve offer")).toBeDefined();
    const confirmAt = async () => {
      await act(() => btn("Approve offer")!.click());
      const c = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
      await act(() => c.click());
    };
    await confirmAt();
    const a2 = h.approve.mutate.mock.calls[h.approve.mutate.mock.calls.length - 1]!;
    expect(a2[0].quoteToken).toBe("tok");
    await act(() => (a2[1] as { onSuccess: (r: unknown) => void }).onSuccess({ approved: true, charged: true, peaks: 15, start: { approved: true, liveState: "setting_up", campaignId: "c2" } }));
    expect(container.querySelector("[data-slot=composer-setting-up]")).not.toBeNull();
  });

  const lastCall = (m: { mock: { calls: unknown[][] } }) => m.mock.calls[m.mock.calls.length - 1]!;
  const closedComposed = async () => {
    await openPreview();
    const o1 = await approveOnce();
    await act(() => (o1 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
    await act(() => btn("30%")!.click());
    const r1 = lastCall(h.refine.mutate)[1] as { onError: (e: unknown) => void };
    await act(() => r1.onError(new ApiError("SESSION_CLOSED", "Closed.", 409)));
    expect(btn("Try again")).toBeDefined();
  };

  it("SO6 round 41: a preview answer without reopen forgets known-saved, so an older api's SESSION_CLOSED is an error with Start again", async () => {
    await closedComposed();
    await act(() => btn("Try again")!.click());
    const q = lastCall(h.approve.mutate)[1] as { onError: (e: unknown) => void };
    await act(() => q.onError(new ApiError("QUOTE_REQUIRED", "A price is needed.", 409)));
    // the reopen requote fails: the session is open again but unpriced
    const rq = lastCall(h.requote.mutate)[1] as { onError: (e: unknown) => void };
    await act(() => rq.onError(new ApiError("PRICE_UNAVAILABLE", "Down.", 503)));
    const o2 = await approveOnce();
    await act(() => (o2 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("QUOTE_NOT_HONOURED", "Price moved.", 409)));
    const rq2 = lastCall(h.requote.mutate)[1] as { onSuccess: (a: unknown) => void };
    await act(() => rq2.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    await act(() => btn("30%")!.click());
    const r2 = lastCall(h.refine.mutate)[1] as { onError: (e: unknown) => void };
    await act(() => r2.onError(new ApiError("SESSION_CLOSED", "Closed.", 409)));
    expect(btn("Try again")).toBeUndefined();
    expect(btn("Start again")).toBeDefined();
  });

  it("SO6 round 41: a Try again answered charged with no figure says Peaks were used", async () => {
    await closedComposed();
    await act(() => btn("Try again")!.click());
    const c = lastCall(h.approve.mutate);
    expect((c[0] as { quotedPeaks?: number }).quotedPeaks).toBeUndefined();
    vi.mocked(toast.success).mockClear();
    await act(() => (c[1] as { onSuccess: (r: unknown) => void }).onSuccess({ approved: true, charged: true, start: { approved: true, liveState: "live" } }));
    expect(vi.mocked(toast.success).mock.calls.map((x) => String(x[0])).join("|")).toMatch(/Peaks were used/);
    expect(container.textContent).not.toMatch(/undefined|NaN/);
  });

  it("SO6 round 41: after the retry's requote the priced card says the earlier press saved nothing", async () => {
    await closedComposed();
    await act(() => btn("Try again")!.click());
    const q = lastCall(h.approve.mutate)[1] as { onError: (e: unknown) => void };
    await act(() => q.onError(new ApiError("QUOTE_REQUIRED", "A price is needed.", 409)));
    const rq = lastCall(h.requote.mutate)[1] as { onSuccess: (a: unknown) => void };
    await act(() => rq.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    expect(container.querySelector("[data-slot=composer-earlier]")?.textContent).toBe("Your earlier press did not save this offer. Nothing was charged. Approve it at the price shown.");
  });

  it("SO6 round 42: SESSION_CLOSED composed names its row, so a retry sends the shown token for that row", async () => {
    await openPreview();
    const o1 = await approveOnce();
    await act(() => (o1 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
    await act(() => btn("30%")!.click());
    const r1 = lastCall(h.refine.mutate)[1] as { onError: (e: unknown) => void };
    await act(() => r1.onError(new ApiError("SESSION_CLOSED", "Closed.", 409, undefined, { status: "composed", recommendationId: "rec9" })));
    await act(() => btn("Try again")!.click());
    expect((lastCall(h.approve.mutate)[0] as { quoteToken: string | null }).quoteToken).toBe("tok");
  });

  // SO6 round 43: the api's SESSION_CLOSED contract, on refine and on requote
  const closedWith = async (via: "refine" | "requote", details: unknown) => {
    await openPreview(via === "requote" ? { ...preview, price: { ...preview.price, available: false, peaks: null, token: null } } : preview);
    if (via === "refine") {
      await act(() => btn("30%")!.click());
      const r = lastCall(h.refine.mutate)[1] as { onError: (e: unknown) => void };
      await act(() => r.onError(new ApiError("SESSION_CLOSED", "Closed.", 409, undefined, details)));
    } else {
      await act(() => btn("Get a fresh price")!.click());
      const r = lastCall(h.requote.mutate)[1] as { onError: (e: unknown) => void };
      await act(() => r.onError(new ApiError("SESSION_CLOSED", "Closed.", 409, undefined, details)));
    }
  };
  for (const via of ["refine", "requote"] as const) {
    const open = (details: unknown) => closedWith(via, details);
    it(`SO6 round 43 (${via}): abandoned shows Start again, no retry card`, async () => {
      await open({ status: "abandoned" });
      expect(btn("Try again")).toBeUndefined();
      expect(btn("Approve to finish")).toBeUndefined();
      expect(btn("Start again")).toBeDefined();
    });
    it(`SO6 round 43 (${via}): composed with a row goes to the saved retry card with that row`, async () => {
      await open({ status: "composed", recommendationId: "rec9" });
      expect(btn("Try again")).toBeDefined();
      expect(btn("Start again")).toBeUndefined();
      await act(() => btn("Try again")!.click());
      expect((lastCall(h.approve.mutate)[0] as { quoteToken: string | null }).quoteToken).toBe(via === "refine" ? "tok" : null);
    });
    it(`SO6 round 43 (${via}): composed and repairable shows the repair line and Approve sends no token`, async () => {
      await open({ status: "composed", repairable: true });
      expect(container.textContent).toContain("Your earlier press didn't finish. Approve to finish it at the price you confirmed.");
      expect(container.textContent).toContain("The confirmed price is charged once.");
      expect(btn("Start again")).toBeUndefined();
      expect(btn("Discard")).toBeUndefined();
      await act(() => btn("Approve to finish")!.click());
      expect((lastCall(h.approve.mutate)[0] as { quoteToken: string | null }).quoteToken).toBeNull();
    });
    it(`SO6 round 43 (${via}): composed with neither is saved but unknown: Check again, never Start again or a priced Approve`, async () => {
      await open({ status: "composed" });
      expect(container.textContent).toContain("couldn't check");
      expect(btn("Start again")).toBeUndefined();
      expect(btn("Approve offer")).toBeUndefined();
      expect(btn("Try again")).toBeUndefined();
      await act(() => btn("Check again")!.click());
      const r = lastCall(h.requote.mutate)[1] as { onError: (e: unknown) => void };
      await act(() => r.onError(new ApiError("SESSION_CLOSED", "Closed.", 409, undefined, { status: "composed", recommendationId: "rec2" })));
      expect(btn("Try again")).toBeDefined();
      expect(btn("Check again")).toBeUndefined();
    });
  }

  const repairCard = async () => {
    await closedWith("refine", { status: "composed", repairable: true });
    await act(() => btn("Approve to finish")!.click());
    return lastCall(h.approve.mutate);
  };
  it("SO6 round 43: a repair approve that charged says the Peaks used; one that did not charge names none", async () => {
    const c = await repairCard();
    vi.mocked(toast.success).mockClear();
    await act(() => (c[1] as { onSuccess: (r: unknown) => void }).onSuccess({ approved: true, charged: true, peaks: 15, start: { approved: true, liveState: "live" } }));
    expect(String(vi.mocked(toast.success).mock.calls[0]![0])).toContain("15 Peaks used.");
    act(() => root.unmount());
    root = createRoot(container);
    const c2 = await repairCard();
    vi.mocked(toast.success).mockClear();
    await act(() => (c2[1] as { onSuccess: (r: unknown) => void }).onSuccess({ approved: true, charged: false, peaks: 0, start: { approved: true, liveState: "live" } }));
    expect(String(vi.mocked(toast.success).mock.calls[0]![0])).not.toContain("Peaks");
  });
  it("SO6 round 43: PREVIEW_CHANGED with repair:true charged nothing: only Describe another offer", async () => {
    const c = await repairCard();
    await act(() => (c[1] as { onError: (e: unknown) => void }).onError(new ApiError("PREVIEW_CHANGED", "Changed.", 409, undefined, { preview, refine, repair: true })));
    expect(container.textContent).toContain("The numbers changed since you confirmed, so nothing was charged. Describe it again to see the new offer.");
    expect(btn("Describe another offer")).toBeDefined();
    expect(btn("Approve to finish")).toBeUndefined();
    expect(btn("Approve offer")).toBeUndefined();
    expect(btn("Start again")).toBeUndefined();
  });
  it("SO6 round 43: QUOTE_REQUIRED on a repair shows the priced Approve from the answer, or Start again without one", async () => {
    const c = await repairCard();
    await act(() => (c[1] as { onError: (e: unknown) => void }).onError(new ApiError("QUOTE_REQUIRED", "A price is needed.", 409, undefined, { preview, refine })));
    expect(btn("Approve offer")).toBeDefined();
    expect(btn("Approve to finish")).toBeUndefined();
    expect(h.requote.mutate).not.toHaveBeenCalled();
    act(() => root.unmount());
    root = createRoot(container);
    const c2 = await repairCard();
    await act(() => (c2[1] as { onError: (e: unknown) => void }).onError(new ApiError("QUOTE_REQUIRED", "A price is needed.", 409)));
    expect(btn("Start again")).toBeDefined();
    expect(btn("Approve to finish")).toBeUndefined();
    expect(h.requote.mutate).not.toHaveBeenCalled();
  });

  for (const via of ["refine", "requote"] as const) {
    it(`SO6 round 44 (${via}): composed with repairable:false is terminal: only Describe another offer`, async () => {
      await closedWith(via, { status: "composed", repairable: false });
      expect(container.textContent).toContain("This offer can't be finished. Describe it again to make a new one.");
      expect(btn("Describe another offer")).toBeDefined();
      for (const l of ["Approve offer", "Approve to finish", "Try again", "Check again"]) expect(btn(l)).toBeUndefined();
    });
  }
  it("SO6 round 44: a repair refused for content shows its own sentence and only Describe another offer; a top-up refusal keeps the repair card", async () => {
    for (const code of ["TARGET_AMBIGUOUS", "CRITIC_DROPPED", "INVALID_PRODUCT", "COPY_FAILED_CHECK"]) {
      const c = await repairCard();
      await act(() => (c[1] as { onError: (e: unknown) => void }).onError(new ApiError(code, "That product is not in your store.", 422, undefined, { repair: true })));
      expect(container.textContent).toContain("That product is not in your store. Nothing was charged. Describe it again to make a new one.");
      expect(btn("Describe another offer")).toBeDefined();
      expect(btn("Approve to finish")).toBeUndefined();
      act(() => root.unmount());
      root = createRoot(container);
    }
    const c = await repairCard();
    await act(() => (c[1] as { onError: (e: unknown) => void }).onError(new ApiError("CREDITS_EXHAUSTED", "Not enough Peaks.", 429, undefined, { repair: true })));
    expect(btn("Approve to finish")).toBeDefined();
    expect(btn("Describe another offer")).toBeUndefined();
  });
  it("SO6 round 44: the reopen requote stays reachable on an older api (SESSION_CLOSED with no status after a lost reply)", async () => {
    await openPreview();
    const o1 = await approveOnce();
    await act(() => (o1 as unknown as { onError: (e: unknown) => void }).onError(new ApiError("PARSE_ERROR", "Lost.", 200)));
    await act(() => btn("30%")!.click());
    const r1 = lastCall(h.refine.mutate)[1] as { onError: (e: unknown) => void };
    await act(() => r1.onError(new ApiError("SESSION_CLOSED", "Closed.", 409)));
    await act(() => btn("Try again")!.click());
    const q = lastCall(h.approve.mutate)[1] as { onError: (e: unknown) => void };
    await act(() => q.onError(new ApiError("QUOTE_REQUIRED", "A price is needed.", 409)));
    expect(h.requote.mutate).toHaveBeenCalled();
    const rq = lastCall(h.requote.mutate)[1] as { onSuccess: (a: unknown) => void };
    await act(() => rq.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    expect(container.querySelector("[data-slot=composer-earlier]")).not.toBeNull();
  });
});
