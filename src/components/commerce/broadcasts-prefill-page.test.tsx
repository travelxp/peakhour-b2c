// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useSyncExternalStore } from "react";

// PROMOAI round 1 (b2c#1081, item 3): a suggestion handed to the composer must not leak into the next blank one.
const h = vi.hoisted(() => {
  const nav = { search: "", version: 0, listeners: new Set<() => void>() };
  return {
    nav,
    drafts: [] as unknown[],
    shownDrafts: [] as unknown[],
    rows: [] as unknown[],
    saves: [] as unknown[],
    lag: false,
    nextId: 1,
    snap: () => nav.version,
    sub: (cb: () => void) => { nav.listeners.add(cb); return () => nav.listeners.delete(cb); },
    go: (search: string) => { nav.search = search; nav.version += 1; nav.listeners.forEach((l) => l()); },
  };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// a whole page per test: slow on a busy machine, so the default five seconds is too tight
vi.setConfig({ testTimeout: 30_000 });
const idle = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false, error: null, reset: vi.fn() };
const overview = { isPending: false, isError: false, data: { stopped: false, recovery: { ready: "ready" }, settings: { broadcasts: { enabled: true } }, ratesAsOf: "2026-11-03", currency: "INR" } };
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZoneState: () => ({ zone: "Asia/Kolkata", ready: true, failed: false, unset: false, retry: () => {} }), useBusinessZone: () => "Asia/Kolkata" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/commerce/promos",
  useRouter: () => ({ replace: (url: string) => h.go(url.includes("?") ? url.slice(url.indexOf("?")) : "") }),
  useSearchParams: () => {
    useSyncExternalStore(h.sub, h.snap, h.snap);
    return new URLSearchParams(h.nav.search);
  },
}));
vi.mock("@/hooks/use-promo-ai", () => ({ usePromoPreview: () => idle, usePromoCollections: () => ({ isPending: false, isError: false, data: { collections: [], synced: false } }), usePromoLearning: () => ({ isPending: true }), usePromoSuggestions: () => ({ isPending: true }), useUseSuggestion: () => idle, useMoreIdeas: () => idle, useDismissSuggestion: () => idle, useSavePromoSettings: () => idle, useSubmitStarters: () => idle }));
vi.mock("@/components/commerce/promo-suggestions", () => ({
  PromoSuggestions: ({ onOpenComposer }: { onOpenComposer: (p: unknown) => void }) => (
    <button onClick={() => onOpenComposer({ name: "From a suggestion", templateName: "hampers", language: "en", bodyParams: ["a", "b"], audience: { kind: "all_opted_in" }, scheduledFor: null, suggestion: { id: "a".repeat(24), kind: "holiday", angle: "news" }, zone: "Asia/Kolkata" })}>stub-suggestion</button>
  ), PromoInsights: () => null, PromoLearning: () => null, HowPeakhourSuggests: () => null }));
vi.mock("@/hooks/use-wa-marketing", () => ({
  useSaveWaSettings: () => idle,
  useWaOverview: () => overview,
  useBroadcasts: () => ({ isPending: false, isError: false, isFetching: false, data: h.rows, refetch: vi.fn() }),
  useCancelBroadcast: () => idle,
  useCreateBroadcast: () => idle,
  usePreviewBroadcast: () => idle,
  useWaProducts: () => ({ data: [] }),
  useWaTemplates: () => ({ isPending: false, isError: false, data: { templates: [{ name: "hampers", language: "en", body: "Hi, {{1}} ships until {{2}}.", slots: 2 }] } }),
}));
vi.mock("@/hooks/use-commerce-console", () => ({
  useDeletePromoDraft: () => idle,
  usePromoDrafts: () => ({ isPending: false, isError: false, isFetching: false, data: h.shownDrafts }),
  useRewritePromo: () => idle,
  useSavePromoDraft: () => ({
    isPending: false,
    mutate: (input: Record<string, unknown>, o: { onSuccess?: (d: unknown) => void }) => {
      h.saves.push(input);
      const now = "2026-12-21T00:00:00Z";
      const prior = input.id ? (h.drafts as Array<Record<string, unknown>>).find((d) => d.id === input.id) : undefined;
      const saved = { ...(prior ?? {}), ...input, id: prior ? prior.id : `d${h.nextId++}`, scheduledFor: null, createdAt: now, updatedAt: now };
      if (!prior) h.drafts.push(saved);
      else Object.assign(prior, saved);
      // the drafts list is read again a little later; until then the page does not know the new draft
      if (!h.lag) h.shownDrafts = [...h.drafts];
      o.onSuccess?.(saved);
    },
  }),
  useSendPromoTest: () => idle,
}));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => 5 }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatDate: (d: string) => d, formatDateTime: (d: string) => d }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const { PromosBody } = await import("./broadcasts");

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  h.drafts = [];
  h.shownDrafts = [];
  h.rows = [];
  h.saves = [];
  h.lag = false;
  h.nextId = 1;
  h.nav.search = "";
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});
const show = () => act(() => root.render(<PromosBody />));
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label)) as HTMLButtonElement | undefined;
const nameBox = () => document.getElementById("bc-name") as HTMLInputElement | null;

describe("Write my own while a suggestion is open", () => {
  it("the header link (same page, no suggestion mark) clears the suggestion", async () => {
    await show();
    await act(() => btn("stub-suggestion")!.click());
    expect(nameBox()!.value).toBe("From a suggestion");
    await act(() => h.go("?item=new"));
    expect(nameBox()!.value).toBe("");
  });
});

describe("a suggestion does not leak into Write my own", () => {
  it("opens with the suggestion, then a later New promo is blank after the save", async () => {
    await show();
    await act(() => btn("stub-suggestion")!.click());
    expect(nameBox()!.value).toBe("From a suggestion");
    await act(() => btn("Save as draft")!.click());
    await act(() => h.go("?item=new"));
    expect(nameBox()!.value).toBe("");
  });
  it("is blank too when the merchant left the composer without saving", async () => {
    await show();
    await act(() => btn("stub-suggestion")!.click());
    expect(nameBox()!.value).toBe("From a suggestion");
    await act(() => h.go(""));
    await act(() => h.go("?item=new"));
    expect(nameBox()!.value).toBe("");
  });
});
