// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { DECIDER_REASON, ROLE_NOTICE, SAFETY_REASON } from "@/lib/commerce-decide";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  recs: [] as unknown[],
  decide: { mutate: vi.fn(), isPending: false, variables: undefined as unknown },
  skip: { mutate: vi.fn(), isPending: false },
  stop: { mutate: vi.fn(), isPending: false },
  start: { mutate: vi.fn(), isPending: false },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-recommendations", () => ({
  useCommerceRecommendations: () => ({ data: { items: h.recs } }),
  useDecideRecommendation: () => h.decide,
}));
vi.mock("@/hooks/use-commerce-console", () => ({ useSkipSuggestion: () => h.skip, useStopTest: () => h.stop }));
vi.mock("@/hooks/use-commerce-pricer", () => ({
  usePricer: () => ({}), usePricerBrief: () => ({}), useMarkdownTests: () => ({}), useStartMarkdownTest: () => h.start,
}));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (n: number) => String(n) }));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => 0 }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { platform: "shopify" } }) }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => children, ConnectStore: () => null, isNoStore: () => false }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/p", useRouter: () => ({ replace: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

const { Suggested, TestsTable, Promotions } = await import("./pricing-page");
const { toast } = await import("sonner");

const proposal = (id: string) => ({ productId: id, sourceProductId: id, title: `Product ${id}`, currentPriceMinor: 1000, suggestedDiscountPct: 20, newPriceMinor: 800, stock: 5, unitsSold: 1, daysOfCover: 90, recoveredCapitalMinor: 100, currency: "INR", reason: "slow", route: "markdown" });
const plan = (over: object = {}) => ({ proposals: [proposal("p1")], guardrails: { marginFloorPct: null, maxDiscountPct: 30, maxOnMarkdown: null }, totalRecoveredCapitalMinor: 0, currency: "INR", ...over }) as never;
const rec = (id: string) => ({ id, type: "dead_stock_recovery", title: `Promo ${id}`, reasonSummary: "slow stock", suggestedDiscount: 15, productCount: 2, expectedRevenueRange: null });
const chain = { rootId: "r1", running: true, tests: [{ campaignId: "c1", rootCampaignId: "r1", parentCampaignId: null, step: 1, depthPct: 10, status: "active", daysRunning: 3, cohortSize: 4, holdoutSize: 4, decision: "pending", decisionReason: null }] };

let container: HTMLDivElement;
let root: Root;
const show = (el: React.ReactElement) => act(() => root.render(el));
const btn = (label: string, scope: ParentNode = container) => [...scope.querySelectorAll("button")].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.recs = [];
  h.decide = { mutate: vi.fn(), isPending: false, variables: undefined };
  h.skip = { mutate: vi.fn(), isPending: false };
  h.stop = { mutate: vi.fn(), isPending: false };
  h.start = { mutate: vi.fn(), isPending: false };
  vi.mocked(toast.success).mockClear(); vi.mocked(toast.info).mockClear(); vi.mocked(toast.error).mockClear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("Start this price test (OA5-1)", () => {
  it("an owner or admin can start; nothing is locked", () => {
    show(<Suggested plan={plan()} query="" />);
    const b = btn("Start this test")!;
    expect(b.disabled).toBe(false);
    expect(container.textContent).not.toContain(ROLE_NOTICE);
  });
  it("an editor sees it locked with the reason and the notice", () => {
    h.access = { known: true, canDecide: false, canAct: true };
    show(<Suggested plan={plan()} query="" />);
    const b = btn("Start this test")!;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe(DECIDER_REASON);
    expect(container.textContent).toContain(ROLE_NOTICE);
  });
});

describe("Not now on a suggested product", () => {
  it("needs an editor or above, with the reason as the title", () => {
    h.access = { known: true, canDecide: false, canAct: false };
    show(<Suggested plan={plan()} query="" />);
    const b = btn("Not now")!;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe(SAFETY_REASON);
  });
  it("an editor can press it", () => {
    h.access = { known: true, canDecide: false, canAct: true };
    show(<Suggested plan={plan()} query="" />);
    act(() => btn("Not now")!.click());
    expect(h.skip.mutate).toHaveBeenCalledWith("p1", expect.anything());
  });
});

describe("left-out lines (OA1-8, H1)", () => {
  const lines = { depthLeftOut: { noCost: 2, belowFloor: 1 }, feesBlocked: 3 };
  it("show on an empty plan under the empty state", () => {
    show(<Suggested plan={plan({ proposals: [], ...lines })} query="" />);
    expect(container.textContent).toContain("2 products stay out of a deeper test because no cost per item is set");
    expect(container.textContent).toContain("3 products wait for channel fees");
  });
  it("show on a partial plan beside the partial note", () => {
    show(<Suggested plan={plan({ truncated: true, ...lines })} query="" />);
    expect(container.textContent).toContain("1 product stays out of a deeper test because it would sell below your margin floor");
    expect(container.textContent).toContain("Your catalog is larger than one pass covers");
  });
  it("show nothing when the api sends none", () => {
    show(<Suggested plan={plan()} query="" />);
    expect(container.textContent).not.toMatch(/stays? out of a deeper test|wait for channel fees/);
  });
});

describe("Stop test (api: owner or admin)", () => {
  it("is shown locked with the reason for a non-decider, and never fires", () => {
    h.access = { known: true, canDecide: false, canAct: true };
    show(<TestsTable chains={[chain] as never} kind="running" />);
    const b = btn("Stop test")!;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe(DECIDER_REASON);
  });
  it("an admin can open the confirm", () => {
    show(<TestsTable chains={[chain] as never} kind="running" />);
    expect(btn("Stop test")!.disabled).toBe(false);
  });
  it.each([
    ["PRICES_KEPT", "warning", "Test stopped"],
    ["STOP_FAILED", "error", "Couldn't stop the test"],
  ] as const)("a %s answer is told as it is", (code, kind, title) => {
    h.stop.mutate = vi.fn((_id, opts: { onError: (e: unknown) => void }) => opts.onError(Object.assign(new Error("The api's sentence."), { code })));
    show(<TestsTable chains={[chain] as never} kind="running" />);
    act(() => btn("Stop test")!.click());
    act(() => [...document.querySelectorAll("button")].filter((b) => b.textContent === "Stop test").pop()!.click());
    expect(toast[kind]).toHaveBeenCalledWith(title, { description: kind === "warning" ? "The api's sentence." : expect.any(String) });
  });
});

describe("Promotions", () => {
  it("Not now opens the optional reason box and sends it trimmed and capped at 200", () => {
    h.recs = [rec("r1")];
    show(<Promotions />);
    expect(container.querySelector("textarea")).toBeNull();
    act(() => btn("Not now")!.click());
    const ta = container.querySelector("textarea")!;
    expect(ta.maxLength).toBe(200);
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    act(() => { set.call(ta, "  too pricey  "); ta.dispatchEvent(new Event("input", { bubbles: true })); });
    act(() => btn("Reject")!.click());
    expect(h.decide.mutate).toHaveBeenCalledWith({ id: "r1", decision: "reject", reason: "too pricey" }, expect.anything());
  });
  it("an empty reason sends none", () => {
    h.recs = [rec("r1")];
    show(<Promotions />);
    act(() => btn("Not now")!.click());
    act(() => btn("Reject")!.click());
    expect(h.decide.mutate.mock.calls[0]![0]).toEqual({ id: "r1", decision: "reject", reason: undefined });
  });
  it("a viewer cannot open the reason box", () => {
    h.access = { known: true, canDecide: false, canAct: false };
    h.recs = [rec("r1")];
    show(<Promotions />);
    expect(btn("Not now")!.disabled).toBe(true);
  });
});

describe("ApproveRecButton toasts (approvalToast / approvalFailure)", () => {
  const run = (answer: unknown | Error) => {
    h.recs = [rec("r1")];
    h.decide.mutate = vi.fn((_v, opts: { onSuccess?: (a: unknown) => void; onError?: (e: unknown) => void }) => (answer instanceof Error ? opts.onError?.(answer) : opts.onSuccess?.(answer)));
    show(<Promotions />);
    act(() => btn("Approve")!.click()); // opens the price-change confirm
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent === "Approve").pop()!;
    act(() => confirm.click());
  };
  it("an offer that was created is a success", () => {
    run({ approvalStatus: "approved", offer: { state: "created" } });
    expect(toast.success).toHaveBeenCalledWith("Promotion approved and set up", expect.anything());
  });
  it("a recorded-only approval is an info toast, not a success", () => {
    run({ approvalStatus: "approved", offer: { state: "not_supported", message: "Not on this store." } });
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith("Saved. Nothing was changed on your store.", { description: "Not on this store." });
  });
  it("a refusal shows the plain failure text", () => {
    run(new Error("boom"));
    expect(toast.error).toHaveBeenCalledWith("Couldn't approve that.", { description: "Please try again." });
  });
});
