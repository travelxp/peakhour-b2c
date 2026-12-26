// @vitest-environment jsdom
// ★ A link that names an idea (`?item=`) lands on it: Waiting and Campaign ideas both read it. An idea outside the lists is read by id and shown at the top;
// a failed read says so with a retry (never "gone"); an idea that is not there is ItemGone.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { ApiError } from "@/lib/api";

const h = vi.hoisted(() => ({
  search: "tab=waiting&item=w9",
  offers: {} as Record<string, unknown>,
  recs: {} as Record<string, unknown>,
  oneWaiting: {} as Record<string, unknown>,
  oneRec: {} as Record<string, unknown>,
  waitingAsked: [] as unknown[],
  recAsked: [] as unknown[],
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-commerce-offers", () => ({
  useOffers: () => h.offers,
  useGetCampaignIdeas: () => ({ mutate: vi.fn(), isPending: false }),
  useDismissOfferIdea: () => ({ mutate: vi.fn(), isPending: false, variables: undefined }),
  useWaitingIdea: (id: string | null, enabled: boolean) => { h.waitingAsked.push([id, enabled]); return enabled ? h.oneWaiting : { data: undefined, isPending: false, isError: false }; },
}));
vi.mock("@/hooks/use-commerce-recommendations", () => ({
  useCommerceRecommendations: () => h.recs,
  useRecommendation: (id: string | null, enabled: boolean) => { h.recAsked.push([id, enabled]); return enabled ? h.oneRec : { data: undefined, isPending: false, isError: false }; },
}));
vi.mock("@/hooks/use-offers-engine", () => ({ useOffersEngine: () => ({ data: { offersEngine: "on" } }) }));
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => ({ known: true, canDecide: true, canAct: true }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "s1", store: null, path: (p: string) => p }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/dashboard/commerce/offers", useSearchParams: () => new URLSearchParams(h.search) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => <>{children}</>, ConnectStore: () => null, isNoStore: () => false }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/commerce/offers-engine-card", () => ({ OffersEngineCard: () => null }));
vi.mock("@/components/commerce/own-offer-budget-row", () => ({ OfferBudgetCard: () => null }));
vi.mock("@/components/commerce/offers-composer", () => ({ OfferComposer: () => null }));
vi.mock("@/components/commerce/offers-running", () => ({ OfferList: () => null }));
vi.mock("@/components/commerce/offers-ideas", () => ({ WaitingIdeas: ({ ideas }: { ideas: { id: string }[] }) => <p data-testid="waiting">{ideas.map((i) => i.id).join(",")}</p> }));

const { OffersPage } = await import("./offers-page");

const rec = (id: string) => ({ id, type: "trending_boost", title: `Idea ${id}`, subtitle: null, suggestedDiscount: 0, suggestedDurationHours: 0, expectedRevenueRange: null, confidenceScore: 1, reasonSummary: "r", approvalStatus: "pending", productCount: 1, productsPreview: [], peaksCharged: 5, peaksUnits: 1, createdAt: null });
const idle = { data: undefined, isPending: false, isError: false, error: null, refetch: vi.fn() };

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<OffersPage />));

beforeEach(() => {
  h.search = "tab=waiting&item=w9";
  h.offers = { data: { waiting: [{ id: "w1" }], offers: [], canDecide: true, timezone: "UTC", codeWriting: false, engineSkip: null }, isPending: false, isError: false };
  h.recs = { data: { items: [rec("c1")] }, isPending: false, isError: false, refetch: vi.fn() };
  h.oneWaiting = { ...idle };
  h.oneRec = { ...idle };
  h.waitingAsked = [];
  h.recAsked = [];
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ""; });

describe("Waiting ideas: ?item= outside the newest page", () => {
  it("reads it by id and shows it first", () => {
    h.oneWaiting = { ...idle, data: { idea: { id: "w9" } } };
    show();
    expect(h.waitingAsked.at(-1)).toEqual(["w9", true]);
    expect(container.querySelector("[data-testid=waiting]")!.textContent).toBe("w9,w1");
  });
  it("does not read when the idea is already in the list", () => {
    h.search = "tab=waiting&item=w1";
    show();
    expect(h.waitingAsked.at(-1)).toEqual(["w1", false]);
  });
  it("a failed read says so with a retry, never gone", () => {
    h.oneWaiting = { ...idle, isError: true, error: new ApiError("X", "boom", 500) };
    show();
    expect(container.textContent).toContain("could not be read");
    expect(container.textContent).toContain("Try again");
    // the error sits ABOVE the list, and the list is still there
    const html = container.innerHTML;
    expect(html.indexOf("could not be read")).toBeLessThan(html.indexOf('data-testid="waiting"'));
    expect(container.querySelector("[data-testid=waiting]")!.textContent).toBe("w1");
  });
  it("no waiting ideas and a 404: the idea is gone, not the empty state", () => {
    h.offers = { data: { waiting: [], offers: [], canDecide: true, timezone: "UTC", codeWriting: false, engineSkip: null }, isPending: false, isError: false };
    h.oneWaiting = { ...idle, isError: true, error: new ApiError("NOT_FOUND", "nope", 404) };
    show();
    expect(container.querySelector("[data-slot=item-gone]")).not.toBeNull();
    expect(container.querySelector("[data-testid=waiting]")).toBeNull();
  });
  it("a 404 falls through to the list, where the queue shows its Gone card", () => {
    h.oneWaiting = { ...idle, isError: true, error: new ApiError("NOT_FOUND", "nope", 404) };
    show();
    expect(container.querySelector("[data-testid=waiting]")!.textContent).toBe("w1");
  });
});

describe("Campaign ideas: ?item=", () => {
  beforeEach(() => { h.search = "tab=campaign&item=c1"; });
  it("marks the idea in the list and does not read it again", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    show();
    expect(h.recAsked.at(-1)).toEqual(["c1", false]);
    const li = container.querySelector("li[data-idea-id=c1]")!;
    expect(li.getAttribute("aria-current")).toBe("true");
    expect(scroll).toHaveBeenCalledTimes(1);
  });
  it("reads an idea outside the first page by id and shows it marked first", () => {
    h.search = "tab=campaign&item=c9";
    h.oneRec = { ...idle, data: { items: [rec("c9")] } };
    show();
    const ids = [...container.querySelectorAll("li[data-idea-id]")].map((l) => l.getAttribute("data-idea-id"));
    expect(ids).toEqual(["c9", "c1"]);
    expect(container.querySelector("li[data-idea-id=c9]")!.getAttribute("aria-current")).toBe("true");
    expect(container.querySelector("li[data-idea-id=c1]")!.getAttribute("aria-current")).toBeNull();
  });
  it("a by-id answer the list would never show (not a campaign type, or already in Waiting) is Gone", () => {
    h.search = "tab=campaign&item=c9";
    h.oneRec = { ...idle, data: { items: [{ ...rec("c9"), type: "rail_change" }] } };
    show();
    expect(container.querySelector("[data-slot=item-gone]")).not.toBeNull();
    expect(container.querySelector("li[data-idea-id=c9]")).toBeNull();
    act(() => root.render(<div />));
    h.oneRec = { ...idle, data: { items: [rec("w1")] } };
    h.search = "tab=campaign&item=w1";
    show();
    expect(container.querySelector("li[data-idea-id=w1]")).toBeNull();
  });
  it("a failed read shows its error above the list, the list still drawn", () => {
    h.search = "tab=campaign&item=c9";
    h.oneRec = { ...idle, isError: true, error: new ApiError("X", "boom", 500) };
    show();
    const html = container.innerHTML;
    expect(html.indexOf("could not be read")).toBeLessThan(html.indexOf("data-idea-id"));
    expect(container.querySelector("li[data-idea-id=c1]")).not.toBeNull();
  });
  it("an idea that is not there is Gone; a failed read says so with a retry", () => {
    h.search = "tab=campaign&item=c9";
    h.oneRec = { ...idle, data: { items: [] } };
    show();
    expect(container.textContent).toMatch(/gone|no longer/i);
    act(() => root.render(<div />));
    h.oneRec = { ...idle, isError: true, error: new ApiError("X", "boom", 500) };
    show();
    expect(container.textContent).toContain("could not be read");
    expect(container.textContent).not.toMatch(/gone/i);
  });
});
