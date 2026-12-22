// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { PromoDraft } from "@/lib/api/commerce-console";

const h = vi.hoisted(() => ({
  previewResolve: null as null | ((v: unknown) => void),
  save: { mutate: vi.fn(), isPending: false },
  create: vi.fn(),
  toast: { success: vi.fn(), warning: vi.fn() },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const idle = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false, error: null, reset: vi.fn() };
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZoneState: () => ({ zone: "Asia/Kolkata", ready: true, failed: false, unset: false, retry: () => {} }), useBusinessZone: () => "Asia/Kolkata" }));
vi.mock("@/hooks/use-promo-ai", () => ({ usePromoPreview: () => idle, usePromoCollections: () => ({ isPending: false, isError: false, data: { collections: [], synced: false } }) }));
vi.mock("@/components/commerce/promo-suggestions", () => ({ PromoSuggestions: () => null, PromoInsights: () => null, PromoLearning: () => null, HowPeakhourSuggests: () => null }));
vi.mock("@/hooks/use-wa-marketing", () => ({
  useSaveWaSettings: () => idle,
  useWaOverview: () => ({}),
  useBroadcasts: () => ({}),
  useCancelBroadcast: () => idle,
  useCreateBroadcast: () => ({ ...idle, mutateAsync: h.create }),
  usePreviewBroadcast: () => ({ ...idle, mutateAsync: () => new Promise((r) => { h.previewResolve = r; }) }),
  useWaProducts: () => ({ data: [] }),
  useWaTemplates: () => ({ isPending: false, isError: false, data: { templates: [{ name: "hampers", language: "en", body: "Hi, {{1}} ships until {{2}}.", slots: 2 }] } }),
}));
vi.mock("@/hooks/use-commerce-console", () => ({
  useDeletePromoDraft: () => idle,
  usePromoDrafts: () => ({ data: [], isError: false }),
  useRewritePromo: () => idle,
  useSavePromoDraft: () => h.save,
  useSendPromoTest: () => idle,
}));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => 5 }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatDate: (d: string) => d, formatDateTime: (d: string) => d }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: h.toast }));

const { Composer, SentTable } = await import("./broadcasts");

const draft = (audience: PromoDraft["audience"]): PromoDraft => ({ id: "d1", name: "Hampers", templateName: "hampers", language: "en", bodyParams: ["Table Story", "17 Dec"], audience, scheduledFor: null, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-02T00:00:00Z" });
const okPreview = { audienceSize: 3, leftOut: 1, estimate: null, estimateLine: "x", message: "m", problems: [] };

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  h.previewResolve = null;
  h.save.mutate.mockClear();
  h.create.mockReset();
  h.toast.warning.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});
const show = (d: PromoDraft) => act(() => root.render(<Composer ratesAsOf="2026-11-03" blocked={null} initial={d} onSaved={() => undefined} onDeleted={() => undefined} onSent={() => undefined} />));
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith(label)) as HTMLButtonElement | undefined;
const type = async (id: string, value: string) => {
  const box = document.getElementById(id) as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(() => { set.call(box, value); box.dispatchEvent(new Event("input", { bubbles: true })); });
};

describe("Send… reads the reach, then asks", () => {
  it("opens the question when the form did not change while the reach was read", async () => {
    await show(draft({ kind: "all_opted_in" }));
    await act(() => btn("Send…")!.click());
    await act(async () => { h.previewResolve!(okPreview); });
    expect(document.body.textContent).toContain("Send to 3 shoppers now?");
  });

  it("drops the result and keeps the question closed when the form changed meanwhile", async () => {
    await show(draft({ kind: "all_opted_in" }));
    await act(() => btn("Send…")!.click());
    await type("bc-name", "Another name");
    await act(async () => { h.previewResolve!(okPreview); });
    expect(document.body.textContent).not.toContain("Send to 3 shoppers now?");
    expect(document.body.textContent).not.toContain("Reaches 3 shoppers");
  });
});

describe("setting a promo up from a draft", () => {
  const send = async (answer: Record<string, unknown>) => {
    h.create.mockResolvedValueOnce({ id: "b1", audienceSize: 3, duplicate: false, ...answer });
    await show(draft({ kind: "all_opted_in" }));
    await act(() => btn("Send…")!.click());
    await act(async () => { h.previewResolve!(okPreview); });
    await act(() => btn("Send now")!.click());
  };
  it("sends the draft's id with the promo, so the api can remove it", async () => {
    await send({ draftRemoved: true });
    expect(h.create.mock.calls[0]![0]).toMatchObject({ draftId: "d1" });
    expect(h.toast.warning).not.toHaveBeenCalled();
  });
  it("warns when the api could not remove the draft, because it is still sendable", async () => {
    await send({ draftRemoved: false });
    expect(h.toast.warning).toHaveBeenCalledTimes(1);
    expect(String(h.toast.warning.mock.calls[0]![0])).toContain("draft could not be removed");
  });
});

describe("saving a draft keeps the group as chosen", () => {
  it("refuses a 'bought a product' draft with no product instead of saving another group", async () => {
    await show(draft({ kind: "bought_product" }));
    await act(() => btn("Save as draft")!.click());
    expect(h.save.mutate).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Choose the product to save this draft");
  });

  it("saves 'bought a product' with its product", async () => {
    await show(draft({ kind: "bought_product", sourceProductId: "P1" }));
    await act(() => btn("Save as draft")!.click());
    expect(h.save.mutate).toHaveBeenCalledTimes(1);
    expect(h.save.mutate.mock.calls[0]![0].audience).toEqual({ kind: "bought_product", sourceProductId: "P1" });
  });
});

describe("the heading and the sent window", () => {
  it("names the promo as it is being typed, and falls back to the saved name when the box is emptied", async () => {
    await show(draft({ kind: "all_opted_in" }));
    const heading = () => document.querySelector('[data-slot="card-title"]')?.textContent ?? "";
    expect(heading()).toContain("Hampers");
    await type("bc-name", "Zed promo");
    expect(heading()).toContain("Zed promo");
    await type("bc-name", "   ");
    expect(heading()).toContain("Hampers");
  });

  it("reads the clock again when the rows change, so a promo that has aged out leaves the table", async () => {
    const row = (id: string) => ({ id, name: `Promo ${id}`, templateName: "t", message: "m", audience: { kind: "all_opted_in" as const }, audienceSize: 5, estimate: null, status: "sent" as const, scheduledFor: "2026-12-10T10:00:00.000Z", startedAt: "2026-12-10T10:00:00.000Z", finishedAt: null, counts: { queued: 0, sent: 5, delivered: 5, read: 1, replied: 0, failed: 0, skipped: 0, attributedOrders: 0, attributedMinor: 0 }, canCancel: false });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-21T00:00:00Z"));
      await act(() => root.render(<SentTable rows={[row("a")]} currency="INR" />));
      expect(document.body.textContent).toContain("Promo a");
      vi.setSystemTime(new Date("2027-02-01T00:00:00Z"));
      await act(() => root.render(<SentTable rows={[row("a")]} currency="INR" />));
      expect(document.body.textContent).toContain("Nothing was sent in the last 30 days");
    } finally {
      vi.useRealTimers();
    }
  });
});
