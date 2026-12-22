// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { SuggestionsAnswer } from "@/lib/promo-ai";

// PROMOAI round 1 (b2c#1081, items 6, 9, 10).
const h = vi.hoisted(() => ({
  q: {} as Record<string, unknown>,
  use: vi.fn(),
  preview: vi.fn(),
  create: vi.fn(),
  saveSettings: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const idle = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false, error: null };
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("@/components/console/confirm-action", () => ({
  ConfirmAction: ({ open, onConfirm }: { open: boolean; onConfirm: () => void }) => (open ? <button onClick={onConfirm}>confirm-stub</button> : null),
}));
vi.mock("@/hooks/use-promo-ai", () => ({
  usePromoSuggestions: () => h.q,
  usePromoLearning: () => ({ isPending: false, isError: false, data: { promos: 2, messages: 12345, lessons: [] } }),
  useUseSuggestion: () => ({ ...idle, mutateAsync: h.use }),
  useMoreIdeas: () => idle,
  useDismissSuggestion: () => idle,
  useSavePromoSettings: () => ({ ...idle, mutate: h.saveSettings }),
  useSubmitStarters: () => idle,
}));
vi.mock("@/hooks/use-wa-marketing", () => ({ useCreateBroadcast: () => ({ ...idle, mutateAsync: h.create }), usePreviewBroadcast: () => ({ ...idle, mutateAsync: h.preview }), useWaOverview: () => ({ data: { settings: { frequencyCap: { max: 1, perDays: 3 } } } }) }));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => 25 }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => `#${n}`, formatDateTime: (d: string) => d, formatDate: (d: string) => d }) }));

const { PromoSuggestions, HowPeakhourSuggests, PromoLearning } = await import("./promo-suggestions");

const starter = (status: string) => ({ kind: "order_by_date", label: "Order-by date", name: "starter_n", language: "en", slots: 2, status });
const answer = (status = "APPROVED"): SuggestionsAnswer => ({
  weekKey: "2026-12-08", zone: "Asia/Kolkata", next: null, lastRun: null, moreAvailable: true, enabled: true, suggestions: true, window: { startHour: 9, endHour: 21 }, windowLabel: "9 am to 9 pm", frequencyCap: { max: 1, perDays: 3 },
  starters: [starter(status)], startersApproved: status === "APPROVED" ? 1 : 0, prices: { use: 25, more: 10 },
  items: [{ id: "a".repeat(24), kind: "holiday", angle: "deadline", starter: "order_by_date", source: "weekly", title: "Christmas hampers", reason: "r", audience: { kind: "purchased_recent", days: 180 }, suggestedAt: "2999-12-11T14:00:00.000Z", reach: 10, expected: null, expectedText: "x" }],
} as unknown as SuggestionsAnswer);

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  h.use.mockReset();
  h.preview.mockReset();
  h.create.mockReset();
  h.saveSettings.mockReset();
  h.toast.error.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label)) as HTMLButtonElement | undefined;

describe("Use this handing back (item 6)", () => {
  it("opens the composer with the time, group and offer the api just answered with, not the card's old ones", async () => {
    h.q = { isPending: false, isError: false, data: answer() };
    h.use.mockResolvedValue({ suggestionId: "a".repeat(24), name: "Written", templateName: "starter_n", language: "en", bodyParams: ["x", "y"], audience: { kind: "lapsed_buyers", days: 90 }, promo: {}, suggestedAt: "2999-12-12T08:00:00.000Z", sendHour: 8, offerCampaignId: "c".repeat(24) });
    h.preview.mockResolvedValue({ audienceSize: 1, problems: ["Your limit is reached."] });
    const onOpenComposer = vi.fn();
    await act(() => root.render(<PromoSuggestions blocked={null} onOpenComposer={onOpenComposer} onScheduled={() => undefined} />));
    await act(() => btn("Use this…")!.click());
    await act(async () => btn("confirm-stub")!.click());
    await act(async () => {});
    expect(onOpenComposer).toHaveBeenCalledTimes(1);
    expect(onOpenComposer.mock.calls[0]![0]).toMatchObject({ scheduledFor: "2999-12-12T08:00:00.000Z", audience: { kind: "lapsed_buyers", days: 90 }, offerCampaignId: "c".repeat(24), bodyParams: ["x", "y"] });
  });
});

describe("a starter Meta has not approved (item 9)", () => {
  it("is not handed to the composer, which says it is waiting on Meta", async () => {
    h.q = { isPending: false, isError: false, data: answer("PENDING") };
    const onOpenComposer = vi.fn();
    await act(() => root.render(<PromoSuggestions blocked={null} onOpenComposer={onOpenComposer} onScheduled={() => undefined} />));
    await act(() => btn("Change something")!.click());
    const p = onOpenComposer.mock.calls[0]![0] as { templateName: string; notice: string };
    expect(p.templateName).toBe("");
    expect(p.notice).toContain("waiting on Meta");
  });
  it("an approved one is handed over as before", async () => {
    h.q = { isPending: false, isError: false, data: answer() };
    const onOpenComposer = vi.fn();
    await act(() => root.render(<PromoSuggestions blocked={null} onOpenComposer={onOpenComposer} onScheduled={() => undefined} />));
    await act(() => btn("Change something")!.click());
    expect(onOpenComposer.mock.calls[0]![0]).toMatchObject({ templateName: "starter_n" });
  });
});

describe("the weekly suggestions switch (item 10)", () => {
  it("says so when it could not be saved", async () => {
    h.q = { isPending: false, isError: false, data: answer() };
    await act(() => root.render(<HowPeakhourSuggests />));
    await act(() => (document.getElementById("promo-suggest-on") as HTMLButtonElement).click());
    expect(h.saveSettings).toHaveBeenCalledTimes(1);
    const opts = h.saveSettings.mock.calls[0]![1] as { onError: (e: unknown) => void };
    await act(() => opts.onError(new Error("boom")));
    expect(h.toast.error).toHaveBeenCalledTimes(1);
    expect(String(h.toast.error.mock.calls[0]![0])).toContain("Nothing was changed");
  });
});

describe("round 2 (items 4, 6, 8)", () => {
  const used = (suggestedAt: string) => ({ suggestionId: "a".repeat(24), name: "Written", templateName: "starter_n", language: "en", bodyParams: ["x", "y"], audience: { kind: "purchased_recent", days: 180 }, promo: {}, suggestedAt, sendHour: 8 });
  const press = async (onOpenComposer: () => void) => {
    await act(() => root.render(<PromoSuggestions blocked={null} onOpenComposer={onOpenComposer} onScheduled={() => undefined} />));
    await act(() => btn("Use this…")!.click());
    await act(async () => btn("confirm-stub")!.click());
    await act(async () => {});
  };
  it("does not create when the api's time is not the one confirmed; the composer opens with the api's time and says it moved", async () => {
    h.q = { isPending: false, isError: false, data: answer() };
    h.use.mockResolvedValue(used("2999-12-12T08:00:00.000Z"));
    const onOpenComposer = vi.fn();
    await press(onOpenComposer);
    expect(h.preview).not.toHaveBeenCalled();
    expect(onOpenComposer.mock.calls[0]![0]).toMatchObject({ scheduledFor: "2999-12-12T08:00:00.000Z" });
    expect((onOpenComposer.mock.calls[0]![0] as { notice: string }).notice).toContain("The time moved");
  });
  it("schedules as before when the api's time is the confirmed one", async () => {
    h.q = { isPending: false, isError: false, data: answer() };
    h.use.mockResolvedValue(used("2999-12-11T14:00:00.000Z"));
    h.preview.mockResolvedValue({ audienceSize: 1, problems: [] });
    h.create.mockResolvedValue({ id: "b1", audienceSize: 1 });
    const onOpenComposer = vi.fn();
    await press(onOpenComposer);
    expect(h.preview).toHaveBeenCalledTimes(1);
    expect(onOpenComposer).not.toHaveBeenCalled();
  });
  it("says weekly suggestions are off, with no ideas and no paid More ideas button", async () => {
    h.q = { isPending: false, isError: false, data: { ...answer(), suggestions: false } };
    await act(() => root.render(<PromoSuggestions blocked={null} onOpenComposer={() => undefined} onScheduled={() => undefined} />));
    expect(document.body.textContent).toContain("Weekly suggestions are off");
    expect(btn("More ideas")).toBeUndefined();
    expect(btn("Use this…")).toBeUndefined();
  });
  it("the learning card counts messages in the merchant's locale", async () => {
    await act(() => root.render(<PromoLearning />));
    expect(document.body.textContent).toContain("#12345 messages");
  });
});
