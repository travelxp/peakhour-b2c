// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useSyncExternalStore } from "react";
import type { PromoDraft } from "@/lib/api/commerce-console";
import type { Broadcast } from "@/lib/wa-marketing";

// The whole page, with the address as a small store so a save really moves the address and the page really reads it back.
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
vi.mock("@/components/commerce/promo-suggestions", () => ({ PromoSuggestions: () => null, PromoInsights: () => null, PromoLearning: () => null, HowPeakhourSuggests: () => null }));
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
const text = () => document.body.textContent ?? "";
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label)) as HTMLButtonElement | undefined;
const nameBox = () => document.getElementById("bc-name") as HTMLInputElement | null;
const type = async (value: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(() => { set.call(nameBox()!, value); nameBox()!.dispatchEvent(new Event("input", { bubbles: true })); });
};
const pickTemplate = async () => {
  const sel = document.getElementById("bc-template") as HTMLSelectElement;
  const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
  await act(() => { set.call(sel, "hampers|en"); sel.dispatchEvent(new Event("change", { bubbles: true })); });
};
const draftRow = (id: string, name: string): PromoDraft => ({ id, name, templateName: "hampers", language: "en", bodyParams: ["a", "b"], audience: { kind: "all_opted_in" }, scheduledFor: null, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-02T00:00:00Z" });

describe("the status poll fails while a promo is being written (review 2026-12-25)", () => {
  it("keeps the composer and what was typed, and says it could not refresh", async () => {
    h.go("?item=new");
    await show();
    await type("Typed promo");
    (overview as { isError: boolean }).isError = true;
    try {
      await show();
      expect(nameBox()?.value).toBe("Typed promo");
      expect(document.querySelector("[data-stale-banner]")).not.toBeNull();
      expect(text()).not.toContain("Nothing was sent.");
    } finally {
      (overview as { isError: boolean }).isError = false;
    }
  });
});

describe("a new promo after a first save", () => {
  it("is its own promo: saving A, then New promo, then saving B leaves both drafts", async () => {
    h.go("?item=new");
    await show();
    await type("Promo A");
    await pickTemplate();
    await act(() => btn("Save as draft")!.click());
    expect(h.nav.search).toBe("?item=draft%3Ad1");
    // the composer is the same one, still showing what was typed
    expect(nameBox()!.value).toBe("Promo A");
    // New promo (the header link): a blank composer
    await act(() => h.go("?item=new"));
    expect(nameBox()!.value).toBe("");
    await type("Promo B");
    await pickTemplate();
    await act(() => btn("Save as draft")!.click());
    expect(h.drafts.map((d) => (d as { name: string }).name)).toEqual(["Promo A", "Promo B"]);
    // the second save made a NEW draft, not an edit of the first
    expect((h.saves[1] as { id?: string }).id).toBeUndefined();
  });
});

describe("the composer survives the lists catching up", () => {
  it("a first save does not swap the composer for 'No promos yet' while the drafts are read again", async () => {
    h.lag = true;
    h.go("?item=new");
    await show();
    await type("Promo A");
    await pickTemplate();
    await act(() => btn("Save as draft")!.click());
    expect(text()).not.toContain("No promos yet");
    expect(nameBox()!.value).toBe("Promo A");
    // and when the drafts arrive, the same composer stays
    h.shownDrafts = [...h.drafts];
    await act(() => h.go(h.nav.search));
    expect(nameBox()!.value).toBe("Promo A");
  });

  it("shows no empty state while a deep link to a draft waits for the drafts", async () => {
    h.go("?item=draft%3Ad9");
    await show();
    expect(text()).not.toContain("No promos yet");
    expect(text()).toContain("not in this view");
  });

  it("keeps the selected draft's composer when a filter hides it", async () => {
    h.drafts = [draftRow("d1", "Hampers")];
    h.shownDrafts = [...h.drafts];
    h.go("?item=draft%3Ad1");
    await show();
    expect(nameBox()!.value).toBe("Hampers");
    await act(() => btn("Sent")!.click());
    expect(nameBox()!.value).toBe("Hampers");
    expect(text()).not.toContain("No promos in this view");
  });

  it("with nothing chosen, an empty filter says so", async () => {
    h.drafts = [draftRow("d1", "Hampers")];
    h.shownDrafts = [...h.drafts];
    await show();
    await act(() => btn("Sent")!.click());
    expect(text()).toContain("No promos in this view");
  });
});

describe("a promo just set up", () => {
  it("never shows another draft's composer under its own address", async () => {
    h.drafts = [draftRow("d1", "Hampers")];
    h.shownDrafts = [...h.drafts];
    h.rows = [{ id: "b0", name: "Old", templateName: "t", message: "m", audience: { kind: "all_opted_in" }, audienceSize: 1, estimate: null, status: "sent", scheduledFor: "2026-12-01T00:00:00Z", startedAt: "2026-12-01T00:00:00Z", finishedAt: null, counts: { queued: 0, sent: 1, delivered: 1, read: 0, replied: 0, failed: 0, skipped: 0, attributedOrders: 0, attributedMinor: 0 }, canCancel: false } satisfies Broadcast];
    h.go("?item=promo%3Anew1");
    await show();
    expect(nameBox()).toBeNull();
  });
});

describe("a name handed in by a link (Make a promo)", () => {
  it("names the new promo, and is taken out of the address once read", async () => {
    h.go("?new=1&name=15%25%20off%20Malabar%20pepper");
    await show();
    expect(nameBox()!.value).toBe("15% off Malabar pepper");
    expect(h.nav.search).not.toContain("name=");
  });
  it("names only a NEW promo: an open draft keeps its own name", async () => {
    h.drafts = [draftRow("d9", "Christmas hampers")];
    h.shownDrafts = [...h.drafts];
    h.go("?item=draft%3Ad9&name=Something%20else");
    await show();
    expect(nameBox()!.value).toBe("Christmas hampers");
  });
  it("is not applied again to the next blank promo after it was read", async () => {
    h.go("?new=1&name=Spring");
    await show();
    expect(nameBox()!.value).toBe("Spring");
    await act(() => h.go("?item=promo%3Aother"));
    await act(() => h.go("?item=new"));
    expect(nameBox()!.value).toBe("");
  });
});

describe("a name that no composer reads is dropped", () => {
  it("another promo open: the name leaves the address and names nothing", async () => {
    h.go("?item=promo%3Aother&name=Spring");
    await show();
    expect(h.nav.search).not.toContain("name=");
  });
  it("opening another item drops it too", async () => {
    h.drafts = [draftRow("d9", "Christmas hampers")];
    h.shownDrafts = [...h.drafts];
    h.go("?item=new&name=Spring");
    await show();
    expect(nameBox()!.value).toBe("Spring");
    await act(() => h.go("?item=draft%3Ad9&name=Late"));
    expect(h.nav.search).not.toContain("name=");
  });
});
