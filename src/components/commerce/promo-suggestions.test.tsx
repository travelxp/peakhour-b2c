import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { SuggestionsAnswer, PromoPreviewAnswer } from "@/lib/promo-ai";

const idle = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false, error: null };
const h = vi.hoisted(() => ({ q: {} as Record<string, unknown> }));
vi.mock("@/hooks/use-promo-ai", () => ({
  usePromoSuggestions: () => h.q,
  usePromoLearning: () => ({ isPending: false, isError: false, data: { promos: 0, messages: 0, lessons: [] } }),
  useUseSuggestion: () => idle,
  useMoreIdeas: () => idle,
  useDismissSuggestion: () => idle,
  useSavePromoSettings: () => idle,
  useSubmitStarters: () => idle,
}));
vi.mock("@/hooks/use-wa-marketing", () => ({ useCreateBroadcast: () => idle, usePreviewBroadcast: () => idle, useWaOverview: () => ({ data: { settings: { frequencyCap: { max: 1, perDays: 3 } } } }) }));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => 25 }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatDateTime: (d: string) => d, formatDate: (d: string) => d }) }));

const { PromoSuggestions, PromoInsights, HowPeakhourSuggests } = await import("./promo-suggestions");

const answer = (over: Partial<SuggestionsAnswer> = {}): SuggestionsAnswer => ({
  weekKey: "2026-12-08", zone: "Asia/Kolkata", next: null, lastRun: null, moreAvailable: true, enabled: true, suggestions: true, window: { startHour: 9, endHour: 21 }, windowLabel: "9 am to 9 pm", frequencyCap: { max: 1, perDays: 3 },
  starters: [{ kind: "order_by_date", label: "Order-by date", name: "n", language: "en", slots: 5, status: "APPROVED" }], startersApproved: 1, prices: { use: 25, more: 10 },
  items: [{ id: "s1", kind: "holiday", angle: "deadline", starter: "order_by_date", source: "weekly", title: "Christmas hampers: last order date", reason: "Christmas is in 17 days.", audience: { kind: "purchased_recent", days: 180 }, suggestedAt: "2999-12-11T14:00:00.000Z", reach: 1060, expected: null, expectedText: "Not enough history yet to estimate orders" }],
  ...over,
});
const view = () => renderToStaticMarkup(<PromoSuggestions blocked={null} onOpenComposer={() => undefined} onScheduled={() => undefined} />);

describe("Peakhour suggests", () => {
  it("shows one suggestion with its reason, reach, the price on Use this, and says nothing is sent without a confirm", () => {
    h.q = { isPending: false, isError: false, data: answer() };
    const out = view();
    expect(out).toContain("Christmas hampers: last order date");
    expect(out).toContain("Why now: ");
    expect(out).toContain("1060");
    expect(out).toContain("Use this…");
    expect(out).toContain("· 25 Peaks");
    expect(out).toContain("Change something");
    expect(out).toContain("Not this one");
    expect(out).toContain("Nothing is sent until you confirm.");
  });
  it("with too little history shows the plain sentence, not a number", () => {
    h.q = { isPending: false, isError: false, data: answer() };
    expect(view()).toContain("Not enough history yet to estimate orders");
  });
  it("shows a range when the api gives one", () => {
    h.q = { isPending: false, isError: false, data: answer({ items: [{ ...answer().items[0]!, expected: { low: 13, high: 20 } }] }) };
    expect(view()).toContain("13 to 20");
  });
  it("loading, error and an empty week are three different states", () => {
    h.q = { isPending: true, isError: false };
    expect(view()).toContain("Looking for this week");
    h.q = { isPending: false, isError: true, refetch: vi.fn() };
    expect(view()).toContain("not an empty week");
    h.q = { isPending: false, isError: false, data: answer({ items: [], lastRun: { weekKey: "2026-12-08", at: "x", heldBack: true, reason: "Your last promo went 2 days ago." } }) };
    const empty = view();
    expect(empty).toContain("Nothing worth sending this week");
    expect(empty).toContain("Your last promo went 2 days ago.");
  });
  it("says why when the store's time zone is not known, never an empty week", () => {
    h.q = { isPending: false, isError: false, data: answer({ zone: null, weekKey: null, needsZone: true, items: [] }) };
    const out = view();
    expect(out).toContain("needs your store&#x27;s time zone");
    expect(out).not.toContain("Nothing worth sending this week");
  });
  it("holds Use this back while Meta has not approved the starter message", () => {
    h.q = { isPending: false, isError: false, data: answer({ starters: [{ kind: "order_by_date", label: "Order-by date", name: "n", language: "en", slots: 5, status: "PENDING" }] }) };
    const out = view();
    expect(out).toContain("Waiting for Meta to approve the message");
    expect(out).toMatch(/<button[^>]*disabled[^>]*>Use this…/);
  });
});

describe("How Peakhour suggests", () => {
  it("says why Meta refused a starter message and what to do", () => {
    h.q = { isPending: false, isError: false, data: answer({ starters: [{ kind: "order_by_date", label: "Order-by date", name: "n", language: "en", slots: 5, status: "REJECTED", reason: "It reads like a promotion without an opt-out" }] }) };
    const out = renderToStaticMarkup(<HowPeakhourSuggests />);
    expect(out).toContain("Meta did not approve it");
    expect(out).toContain("Meta says: It reads like a promotion without an opt-out.");
    expect(out).toContain("Change its wording in WhatsApp templates");
  });
  it("shows the hours, the limit and the starters' status", () => {
    h.q = { isPending: false, isError: false, data: answer() };
    const out = renderToStaticMarkup(<HowPeakhourSuggests />);
    expect(out).toContain("9 am to 9 pm");
    expect(out).toContain("1 message every 3 days");
    expect(out).toContain("1 of 1 approved by Meta");
  });
});

const preview: PromoPreviewAnswer = {
  zone: "Asia/Kolkata", window: { startHour: 9, endHour: 21 }, windowLabel: "9 am to 9 pm",
  groups: [{ rule: { kind: "purchased_recent", days: 180 }, reach: 1060, failedLeftOut: 0, leftOut: 4, tooLarge: false, expected: null, expectedText: "Not enough history yet to estimate orders" }],
  clash: { overLimit: 2, cartReminder: 31, freeAt: "2026-12-13T10:00:00Z", reach: 1027, otherPromos: [] },
  estimate: { value: null, line: "" },
  readTimes: { total: 4685, inWindowReads: 4000, bands: [{ from: 9, to: 12, reads: 560, pct: 14 }, { from: 18, to: 21, reads: 2160, pct: 54 }], best: null, suggestedHour: 19.5, basis: "reads", suggestedLabel: "7:30 pm", reads: 4685 },
  suggestedAt: "2026-12-11T14:00:00Z", sendAt: { requested: "2026-12-11T14:00:00Z", effective: "2026-12-11T14:00:00Z", waits: false, opensAt: null },
};
describe("the composer's insights", () => {
  it("shows who is left out, cart reminders first, with leave out and send later", () => {
    const out = renderToStaticMarkup(<PromoInsights preview={preview} sendLater={false} onSendLater={() => undefined} />);
    expect(out).toContain("33 shoppers are left out for now");
    expect(out).toContain("Cart reminders always come first");
    expect(out).toContain("Leave them out");
    expect(out).toContain("Send them on 2026-12-13T10:00:00Z");
    expect(out).toContain("54%");
  });
  it("says so when a send waits for the sending hours", () => {
    const out = renderToStaticMarkup(<PromoInsights preview={{ ...preview, sendAt: { requested: "a", effective: "b", waits: true, opensAt: "2026-12-12T03:30:00Z" } }} sendLater={false} onSendLater={() => undefined} />);
    expect(out).toContain("outside your sending hours");
  });
});
