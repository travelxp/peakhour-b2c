// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { CatalogItem } from "@/hooks/use-commerce-catalog";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  save: {} as { mutate: ReturnType<typeof vi.fn>; isPending: boolean },
  business: { _id: "b1" } as { _id: string },
  merchant: "m1" as string | undefined,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-product-cost", () => ({ useSetProductCost: () => h.save }));
vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({ formatNumber: (n: number, o?: { currency?: string }) => (o?.currency ? `${o.currency} ${n}` : String(n)) }),
}));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: h.merchant }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: h.business }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => children, ConnectStore: () => null, isNoStore: () => false }));
vi.mock("next/navigation", () => ({ usePathname: () => "/p", useRouter: () => ({ replace: () => {} }), useSearchParams: () => new URLSearchParams("") }));

const { CostNotice, CostSection } = await import("./products-page");

const item = (over: Partial<CatalogItem> = {}): CatalogItem => ({
  productId: "p1", title: "Jar", imageUrl: null, priceMinor: 1000, currency: "INR", status: "active", channel: "woocommerce",
  health: { qualityScore: 0.9, issues: [] }, sourceProductId: "s1", category: null, vendor: null, stock: 3, unitsSold: 1, unitCost: null, costEditable: true, ...over,
});

let container: HTMLDivElement;
let root: Root;
const show = (el: React.ReactElement) => act(() => root.render(el));
const btn = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;
const input = () => container.querySelector("input") as HTMLInputElement;
const type = (value: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => { set.call(input(), value); input().dispatchEvent(new Event("input", { bubbles: true })); });
};
const notice = (over: Partial<Parameters<typeof CostNotice>[0]> = {}) =>
  <CostNotice read="worked" storeCount={23} loadedCount={23} capped={false} owner="Shopify" anyEditable={false} canShow onShow={() => {}} onRetry={() => {}} retrying={false} {...over} />;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.save = { mutate: vi.fn(), isPending: false };
  h.business = { _id: "b1" };
  h.merchant = "m1";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("Cost missing banner", () => {
  it("counts the missing costs from the api and points to Shopify when the store owns the field", () => {
    show(notice());
    expect(container.textContent).toContain("Costs missing on 23 products.");
    expect(container.textContent).toContain("in Shopify");
    expect(container.querySelector('a[href="/dashboard/integrations"]')).not.toBeNull();
  });
  const labels = () => [...container.querySelectorAll("button")].map((b) => b.textContent);
  it("where costs are editable here and you may decide, the button counts the editable missing costs in the opened list and opens it", () => {
    const onShow = vi.fn();
    show(notice({ anyEditable: true, editableMissing: 12, onShow }));
    expect(labels()).toContain("Add the 12 costs");
    act(() => btn("Add the 12 costs")!.click());
    expect(onShow).toHaveBeenCalled();
    show(notice({ anyEditable: true, editableMissing: 1 }));
    expect(labels()).toContain("Add the 1 cost");
  });
  it("gives no number when the list is capped, and says Show them where the store owns the cost or the role may not decide", () => {
    show(notice({ anyEditable: true, editableMissing: 12, capped: true }));
    expect(labels()).toContain("Add the costs");
    show(notice({ anyEditable: false }));
    expect(labels()).toContain("Show them");
    h.access = { known: true, canDecide: false, canAct: false };
    show(notice({ anyEditable: true, editableMissing: 12 }));
    expect(labels()).toContain("Show them");
    expect(labels().some((l) => l?.startsWith("Add the"))).toBe(false);
  });
  it("a failed cost read claims nothing is missing and offers Try again", () => {
    const onRetry = vi.fn();
    show(notice({ read: "failed", storeCount: undefined, onRetry }));
    expect(container.textContent).not.toContain("Costs missing on");
    expect(container.textContent).toContain("says nothing about missing costs");
    act(() => btn("Try again")!.click());
    expect(onRetry).toHaveBeenCalled();
  });
  it("while page 1 is still loading it says nothing: no failure, no missing claim", () => {
    show(notice({ read: "loading", storeCount: undefined }));
    expect(container.textContent).toBe("");
  });
  it("shows nothing at a count of zero, and admits when only some are in the loaded page", () => {
    show(notice({ storeCount: 0 }));
    expect(container.textContent).toBe("");
    show(notice({ storeCount: 230, loadedCount: 40, capped: true }));
    expect(container.textContent).toContain("40 of them are in the products loaded here");
  });
});

describe("Cost per item in the product panel", () => {
  it("is read only where the store owns the field, and says where to change it", () => {
    show(<CostSection item={item({ costEditable: false, channel: "shopify", unitCost: 12.5 })} read="worked" />);
    expect(input()).toBeNull();
    expect(container.textContent).toContain("INR 12.5");
    expect(container.textContent).toContain("Set in Shopify");
  });
  it("saves the typed figure as a string, and clears with null", () => {
    show(<CostSection item={item({ unitCost: 12.5 })} read="worked" />);
    expect(input().value).toBe("12.5");
    type("13.20");
    act(() => btn("Save")!.click());
    expect(h.save.mutate).toHaveBeenCalledWith({ productId: "p1", cost: "13.20" }, expect.anything());
    act(() => btn("Clear")!.click());
    expect(h.save.mutate).toHaveBeenLastCalledWith({ productId: "p1", cost: null }, expect.anything());
  });
  it("respects minor units and sends nothing for a bad figure", () => {
    show(<CostSection item={item({ currency: "JPY" })} read="worked" />);
    type("12.5");
    act(() => btn("Save")!.click());
    expect(h.save.mutate).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("whole number");
  });
  it("shows a 409 in the api's words, and a 5xx in plain ones", () => {
    show(<CostSection item={item()} read="worked" />);
    type("5");
    act(() => btn("Save")!.click());
    const o = h.save.mutate.mock.calls[0]![1] as { onError: (e: unknown) => void };
    act(() => o.onError({ status: 409, message: "Cost per item is set in Shopify." }));
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("Cost per item is set in Shopify.");
    act(() => o.onError({ status: 503, message: "upstream" }));
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("Couldn't save that. Try again in a moment.");
  });
  it("is read only for an editor, with the reason", () => {
    h.access = { known: true, canDecide: false, canAct: true };
    show(<CostSection item={item()} read="worked" />);
    expect(input()).toBeNull();
    expect(container.textContent).toContain("Only an owner or admin can change a cost per item");
  });
  it("a missing cost reads Missing, an unreadable one Not available, never 0", () => {
    show(<CostSection item={item({ costEditable: false })} read="worked" />);
    expect(container.textContent).toContain("Missing");
    show(<CostSection item={item({ costEditable: false })} read="failed" />);
    expect(container.textContent).toContain("Not available");
    expect(container.textContent).not.toMatch(/\b0\b/);
  });
  it("a business switch drops a half-typed cost", () => {
    show(<CostSection item={item()} read="worked" />);
    type("9");
    h.business = { _id: "b2" };
    show(<CostSection item={item()} read="worked" />);
    expect(input().value).toBe("");
  });
  it("a loading cost reads Reading, not Not available", () => {
    show(<CostSection item={item({ costEditable: false })} read="loading" />);
    expect(container.textContent).toContain("Reading");
    expect(container.textContent).not.toContain("Not available");
    expect(container.textContent).not.toContain("couldn't read");
    expect(input()).toBeNull();
  });
  it("a store switch drops a half-typed cost, even inside one business", () => {
    show(<CostSection item={item()} read="worked" />);
    type("9");
    h.merchant = "m2";
    show(<CostSection item={item()} read="worked" />);
    expect(input().value).toBe("");
  });
});
