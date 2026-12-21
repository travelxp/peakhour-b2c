// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { PromoDraft } from "@/lib/api/commerce-console";

const h = vi.hoisted(() => ({
  previewResolve: null as null | ((v: unknown) => void),
  save: { mutate: vi.fn(), isPending: false },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const idle = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false, error: null, reset: vi.fn() };
vi.mock("@/hooks/use-wa-marketing", () => ({
  useSaveWaSettings: () => idle,
  useWaOverview: () => ({}),
  useBroadcasts: () => ({}),
  useCancelBroadcast: () => idle,
  useCreateBroadcast: () => idle,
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
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const { Composer } = await import("./broadcasts");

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
