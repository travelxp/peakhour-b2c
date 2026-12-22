// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { PromoDraft } from "@/lib/api/commerce-console";
import type { PromoPrefill } from "./promo-suggestions";

// PROMOAI round 1 (b2c#1081): what the composer keeps of a suggestion, what it clears, and the days of "not bought".
const h = vi.hoisted(() => ({
  saves: [] as Array<Record<string, unknown>>,
  previews: [] as Array<Record<string, unknown>>,
  insights: [] as Array<{ onSuccess?: (a: unknown) => void }>,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const idle = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false, error: null, reset: vi.fn() };
const zone = vi.hoisted(() => ({ v: { zone: "Asia/Kolkata" as string | null, ready: true, failed: false, unset: false, retry: () => {} } }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZoneState: () => zone.v, useBusinessZone: () => "Asia/Kolkata" }));
vi.mock("@/hooks/use-promo-ai", () => ({
  usePromoPreview: () => ({ ...idle, mutate: (_a: unknown, o: { onSuccess?: (a: unknown) => void }) => h.insights.push(o) }),
  usePromoCollections: () => ({ isPending: false, isError: false, data: { collections: [], synced: false } }),
}));
vi.mock("@/components/commerce/promo-suggestions", () => ({
  PromoSuggestions: () => null,
  PromoLearning: () => null,
  HowPeakhourSuggests: () => null,
  PromoInsights: ({ sendLater, onSendLater }: { sendLater: boolean; onSendLater: (v: boolean) => void }) => (
    <div data-insights>
      <p>INSIGHTS later={String(sendLater)}</p>
      <button onClick={() => onSendLater(true)}>stub-later</button>
      <button onClick={() => onSendLater(false)}>stub-leave</button>
    </div>
  ),
}));
vi.mock("@/hooks/use-wa-marketing", () => ({
  useSaveWaSettings: () => idle,
  useWaOverview: () => ({}),
  useBroadcasts: () => ({}),
  useCancelBroadcast: () => idle,
  useCreateBroadcast: () => idle,
  usePreviewBroadcast: () => ({ ...idle, mutateAsync: async (d: Record<string, unknown>) => { h.previews.push(d); return { audienceSize: 3, leftOut: 1, estimate: null, estimateLine: "x", message: "m", problems: [] }; } }),
  useWaProducts: () => ({ data: [] }),
  useWaTemplates: () => ({ isPending: false, isError: false, data: { templates: [{ name: "hampers", language: "en", body: "Hi, {{1}} ships until {{2}}.", slots: 2 }] } }),
}));
vi.mock("@/hooks/use-commerce-console", () => ({
  useDeletePromoDraft: () => idle,
  usePromoDrafts: () => ({ data: [], isError: false }),
  useRewritePromo: () => idle,
  useSavePromoDraft: () => ({ isPending: false, mutate: (input: Record<string, unknown>) => h.saves.push(input) }),
  useSendPromoTest: () => idle,
}));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => 5 }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatDate: (d: string) => d, formatDateTime: (d: string) => d }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

const { Composer } = await import("./broadcasts");

const SID = "a".repeat(24);
const OID = "b".repeat(24);
const prefill: PromoPrefill = {
  name: "Christmas hampers", templateName: "hampers", language: "en", bodyParams: ["a", "b"], audience: { kind: "all_opted_in" },
  scheduledFor: "2999-12-11T14:00:00.000Z", suggestion: { id: SID, kind: "holiday", angle: "deadline" }, zone: "Pacific/Kiritimati", offerCampaignId: OID,
};
const saved = (over: Partial<PromoDraft> = {}): PromoDraft => ({ id: "d1", name: "Hampers", templateName: "hampers", language: "en", bodyParams: ["a", "b"], audience: { kind: "all_opted_in" }, scheduledFor: null, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-02T00:00:00Z", ...over });

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  zone.v = { zone: "Asia/Kolkata", ready: true, failed: false, unset: false, retry: () => {} };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  h.saves = [];
  h.previews = [];
  h.insights = [];
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});
const show = (initial: PromoDraft | null, pre: PromoPrefill | null) => act(() => root.render(<Composer ratesAsOf="2026-11-03" blocked={null} initial={initial} prefill={pre} onSaved={() => undefined} onDeleted={() => undefined} onSent={() => undefined} />));
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label)) as HTMLButtonElement | undefined;
const text = () => document.body.textContent ?? "";
const type = async (id: string, value: string) => {
  const box = document.getElementById(id) as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(() => { set.call(box, value); box.dispatchEvent(new Event("input", { bubbles: true })); });
};
const send = async () => {
  await act(() => (btn("Schedule…") ?? btn("Send…"))!.click());
  await act(async () => {});
};
// who the limit and the cart reminders leave out is the clash, never a group's opt-outs
const answer = (left: number, optOuts = 7) => ({ groups: [{ rule: { kind: "all_opted_in" }, reach: 5, failedLeftOut: 0, leftOut: optOuts, tooLarge: false, expected: null, expectedText: "x" }], clash: { overLimit: left, cartReminder: 0 } });

describe("the tag and the offer outlive the prefill (item 2)", () => {
  it("a draft saved after the prefill went away still carries the suggestion and the offer", async () => {
    await show(null, prefill);
    await show(null, null); // the prop becomes null once the draft is saved and read again
    await act(() => btn("Save as draft")!.click());
    expect(h.saves[0]).toMatchObject({ promo: { suggestionId: SID, kind: "holiday", angle: "deadline" }, offerCampaignId: OID });
  });
  it("a promo sent after the prefill went away is still tagged, with the offer to check", async () => {
    await show(null, prefill);
    await show(null, null);
    await send();
    expect(h.previews[0]).toMatchObject({ promo: { suggestionId: SID, kind: "holiday" }, offerCampaignId: OID });
  });
  it("a reopened draft keeps what the api stored with it", async () => {
    await show(saved({ promo: { suggestionId: SID, kind: "win_back", angle: "win_back" }, offerCampaignId: OID }), null);
    await send();
    expect(h.previews[0]).toMatchObject({ promo: { suggestionId: SID, kind: "win_back", angle: "win_back" }, offerCampaignId: OID });
  });
});

describe("the send hour is the store's (item 7)", () => {
  it("is read in the store's zone, not the browser's, even after the prefill is gone", async () => {
    await show(null, prefill);
    await show(null, null);
    await send();
    // 14:00 UTC is 04:00 at UTC+14
    expect((h.previews[0]!.promo as { sendHour: number }).sendHour).toBe(4);
  });
});

describe("not bought a product keeps its days (item 5)", () => {
  it("shows Days back for it, and saves the days it was seeded with", async () => {
    await show(saved({ audience: { kind: "not_bought_product", sourceProductId: "p1", days: 60 } }), null);
    const days = document.getElementById("bc-days") as HTMLInputElement | null;
    expect(days?.value).toBe("60");
    await act(() => btn("Save as draft")!.click());
    expect(h.saves[0]!.audience).toEqual({ kind: "not_bought_product", sourceProductId: "p1", days: 60 });
  });
  it("sends the days when it is checked", async () => {
    await show(saved({ audience: { kind: "not_bought_product", sourceProductId: "p1", days: 60 } }), null);
    await type("bc-days", "90");
    await send();
    expect(h.previews[0]!.audience).toEqual({ kind: "not_bought_product", sourceProductId: "p1", days: 90 });
  });
});

describe("the reach read does not outlive the form (items 4 and 8)", () => {
  it("drops the insights when anything on the form changes", async () => {
    await show(saved(), null);
    await send();
    await act(() => h.insights[0]!.onSuccess!(answer(2)));
    expect(text()).toContain("INSIGHTS");
    await type("bc-name", "Another name");
    expect(text()).not.toContain("INSIGHTS");
  });
  it("clears the old insights as a new review starts", async () => {
    await show(saved(), null);
    await send();
    await act(() => h.insights[0]!.onSuccess!(answer(2)));
    expect(text()).toContain("INSIGHTS");
    // a second review of the same form: the first answer is gone while the second is read
    await act(() => btn("Send…")!.click());
    expect(text()).not.toContain("INSIGHTS");
  });
  it("forgets 'send them later' when the form changes", async () => {
    await show(saved(), null);
    await send();
    await act(() => h.insights[0]!.onSuccess!(answer(2)));
    await act(() => btn("stub-later")!.click());
    await type("bc-name", "Another name");
    await send();
    expect(h.previews[1]).not.toHaveProperty("sendLater");
  });
  it("forgets 'send them later' when the new read shows nobody left out", async () => {
    await show(saved(), null);
    await send();
    await act(() => h.insights[0]!.onSuccess!(answer(2)));
    await act(() => btn("stub-later")!.click());
    await send();
    expect(h.previews[1]).toHaveProperty("sendLater", true);
    await act(() => h.insights[1]!.onSuccess!(answer(0)));
    await send();
    expect(h.previews[2]).not.toHaveProperty("sendLater");
  });
});

describe("round 2 (items 1, 3, 5, 7)", () => {
  it("forgets 'send them later' when the limit and cart reminders leave nobody out, whatever the opt-outs", async () => {
    await show(saved(), null);
    await send();
    await act(() => h.insights[0]!.onSuccess!(answer(2)));
    await act(() => btn("stub-later")!.click());
    await send();
    // nobody is over the limit now, although 9 shoppers opted out: the choice has nothing left to decide
    await act(() => h.insights[1]!.onSuccess!(answer(0, 9)));
    await send();
    expect(h.previews[2]).not.toHaveProperty("sendLater");
  });
  it("keeps 'send them later' while the limit still leaves shoppers out, even with no opt-outs", async () => {
    await show(saved(), null);
    await send();
    await act(() => h.insights[0]!.onSuccess!(answer(2)));
    await act(() => btn("stub-later")!.click());
    await send();
    await act(() => h.insights[1]!.onSuccess!(answer(3, 0)));
    await send();
    expect(h.previews[2]).toHaveProperty("sendLater", true);
  });
  it("pressing the choice that is already made changes nothing and keeps the read", async () => {
    await show(saved(), null);
    await send();
    await act(() => h.insights[0]!.onSuccess!(answer(2)));
    await act(() => btn("stub-leave")!.click());
    expect(text()).toContain("INSIGHTS");
  });
  it("not bought a product sends no days until the merchant fills them", async () => {
    await show(saved({ audience: { kind: "not_bought_product", sourceProductId: "p1" } }), null);
    expect((document.getElementById("bc-days") as HTMLInputElement).value).toBe("");
    await send();
    expect(h.previews[0]!.audience).toEqual({ kind: "not_bought_product", sourceProductId: "p1" });
    await act(() => btn("Save as draft")!.click());
    expect(h.saves[0]!.audience).toEqual({ kind: "not_bought_product", sourceProductId: "p1" });
  });
  it("names the limit in the chip and the help when days are set", async () => {
    await show(saved({ audience: { kind: "not_bought_product", sourceProductId: "p1", days: 45 } }), null);
    expect(text()).toContain("Bought in the last 45 days, never a product");
    expect(text()).toContain("bought from you in the last 45 days");
  });
  it("a reopened draft keeps its saved values; one the message has no blank for is named, not dropped silently", async () => {
    await show(saved({ bodyParams: ["Table Story", "17 Dec", "extra"] }), null);
    expect(document.querySelector("[data-slot-note]")?.textContent).toContain('"extra"');
    await show(saved({ bodyParams: ["Table Story", "17 Dec"] }), null);
  });
});

describe("the send time and the send hour are on the business zone (TZONE review)", () => {
  it("a typed send time is read on the business zone, not the browser's", async () => {
    zone.v = { zone: "Asia/Dubai", ready: true, failed: false, unset: false, retry: () => {} };
    await show(saved({ scheduledFor: "2999-12-11T06:00:00.000Z" }), null);
    // the saved instant is shown as Dubai's wall clock (06:00Z is 10:00 in Dubai)
    expect((document.querySelector('input[aria-label="Send at"]') as HTMLInputElement).value).toBe("2999-12-11T10:00");
    await act(() => {
      const box = document.querySelector('input[aria-label="Send at"]') as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, "2999-12-12T09:30");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await send();
    expect(h.previews[0]!.scheduledFor).toBe("2999-12-12T05:30:00.000Z");
  });
  it("with no zone known the promo is sent WITHOUT a send-hour tag (and not with a guessed one)", async () => {
    zone.v = { zone: null, ready: false, failed: true, unset: false, retry: () => {} };
    await show(saved(), null);
    await send();
    expect(h.previews[0]).toBeDefined();
    expect("promo" in h.previews[0]!).toBe(false);
  });
});
