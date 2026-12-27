// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const URL = "https://s.myshopify.com/admin/apps/c1/merchandising/rails/new";
const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  feature: true,
  noStore: false,
  enabledArgs: [] as Array<boolean | undefined>,
  list: {} as { data?: { supported: boolean; canDecide: boolean; newRailUrl?: string | null } },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-feature", () => ({ useFeature: () => ({ allowed: h.feature }) }));
vi.mock("@/hooks/use-commerce-rails", () => ({ useRails: (enabled?: boolean) => { h.enabledArgs.push(enabled); return h.list; } }));
vi.mock("@/components/commerce/store-required", () => ({ useNoStore: () => h.noStore }));

const { NewRailButton } = await import("./rails-new");

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<NewRailButton />));

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.feature = true;
  h.noStore = false;
  h.enabledArgs = [];
  h.list = { data: { supported: true, canDecide: true, newRailUrl: URL } };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("New rail", () => {
  it("opens the Shopify app's Add a Smart Rail screen in the admin", async () => {
    await show();
    const a = container.querySelector("a")!;
    expect(a.getAttribute("href")).toBe(URL);
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.textContent).toContain("New rail");
  });

  it("sends no read where the page would not: not without Commerce on the plan, not for a business with no store", async () => {
    h.feature = false;
    await show();
    h.feature = true;
    h.noStore = true;
    await show();
    expect(h.enabledArgs.length).toBeGreaterThan(0);
    expect(h.enabledArgs.every((e) => e === false)).toBe(true);
    h.noStore = false;
    h.enabledArgs = [];
    await show();
    expect(h.enabledArgs.every((e) => e === true)).toBe(true);
  });

  it("is not drawn on a plan without Commerce (the page's own gate)", async () => {
    h.feature = false;
    await show();
    expect(container.textContent).toBe("");
  });

  it("is drawn only for an owner or admin on a Shopify store, and only with a link", async () => {
    h.access = { known: true, canDecide: false, canAct: false };
    await show();
    expect(container.textContent).toBe("");
    h.access = { known: true, canDecide: true, canAct: true };
    for (const data of [{ supported: false, canDecide: true, newRailUrl: URL }, { supported: true, canDecide: false, newRailUrl: URL }, { supported: true, canDecide: true, newRailUrl: null }, { supported: true, canDecide: true }, undefined]) {
      h.list = { data };
      await show();
      expect(container.textContent).toBe("");
    }
  });
});
