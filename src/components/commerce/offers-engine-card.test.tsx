// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { OffersEngineView } from "@/hooks/use-offers-engine";

const h = vi.hoisted(() => ({
  ids: { orgId: "o1", merchantId: "m1" },
  mounts: 0,
  access: { known: true, canDecide: true, canAct: true },
  q: {} as Record<string, unknown>,
  save: {} as { mutate: ReturnType<typeof vi.fn>; isPending: boolean; isError: boolean; error?: unknown },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-offers-engine", () => ({ useOffersEngine: () => h.q, useSetOffersEngine: () => h.save }));

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: h.ids.orgId } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: h.ids.merchantId }) }));
vi.mock("@/components/commerce/own-offer-budget-row", async () => {
  const React = await import("react");
  return { OwnOfferBudgetRow: () => { React.useEffect(() => { h.mounts += 1; }, []); return null; } };
});

const { OffersEngineCard, ON_LINE, OWNER_ONLY_LINE, SAVE_ERROR, OFF_LINE_FALLBACK } = await import("./offers-engine-card");

const tasks = [
  { label: "Daily offer ideas", when: "each offer idea", peaks: 3 },
  { label: "Stock check", when: "each few groups", peaks: null },
  { label: "Add-on pairing", when: "each look", peaks: 0 },
  { label: "Single", when: "each one", peaks: 1 },
];
const on: OffersEngineView = { offersEngine: "on", offLine: null, tasks };
const OFF_LINE = "Offers that are already live keep running until they end. Waiting offers can still be approved or undone.";
const off: OffersEngineView = { offersEngine: "off", offLine: OFF_LINE, tasks };

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<OffersEngineCard />));
const sw = () => container.querySelector('[role="switch"]') as HTMLButtonElement;
const btn = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;

beforeEach(() => {
  h.ids = { orgId: "o1", merchantId: "m1" };
  h.mounts = 0;
  h.access = { known: true, canDecide: true, canAct: true };
  h.q = { data: on, isPending: false, error: null, refetch: vi.fn() };
  h.save = { mutate: vi.fn(), isPending: false, isError: false };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("Offers Engine card", () => {
  it("is on by default, with the Peaks line per task and a price-not-set line, never free for null", () => {
    show();
    expect(sw().getAttribute("aria-checked")).toBe("true");
    expect(container.textContent).toContain(ON_LINE);
    expect(container.textContent).toContain("3 Peaks");
    expect(container.textContent).toMatch(/Stock check.*price not set/);
    expect(container.textContent).toMatch(/Add-on pairing.*Free/);
    expect(container.textContent).not.toMatch(/₹|£|\$|AI credits/);
  });

  it("asks before switching off, and saves off only on confirm", () => {
    show();
    act(() => sw().click());
    expect(h.save.mutate).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Switch the Offers Engine off?");
    act(() => btn("Switch off")!.click());
    expect(h.save.mutate).toHaveBeenCalledWith("off");
  });

  it("shows the api's offLine verbatim while off, and turning on needs no confirm", () => {
    h.q = { ...h.q, data: off };
    show();
    expect(sw().getAttribute("aria-checked")).toBe("false");
    expect(container.textContent).toContain(OFF_LINE);
    act(() => sw().click());
    expect(h.save.mutate).toHaveBeenCalledWith("on");
    expect(container.textContent).not.toContain("Switch the Offers Engine off?");
  });

  it("is read-only for a non-owner, with the owner-only sentence", () => {
    h.access = { known: true, canDecide: false, canAct: true };
    show();
    expect(sw().disabled).toBe(true);
    expect(container.textContent).toContain(OWNER_ONLY_LINE);
  });

  it("says so when a save fails", () => {
    h.save = { ...h.save, isError: true };
    show();
    expect(container.textContent).toContain(SAVE_ERROR);
  });

  it("shows saving while the save runs", () => {
    h.save = { ...h.save, isPending: true };
    show();
    expect(container.textContent).toContain("Saving");
    expect(sw().disabled).toBe(true);
  });

  it("shows loading, and a failed read is an error, never a switch showing off", () => {
    h.q = { data: undefined, isPending: true, error: null, refetch: vi.fn() };
    show();
    expect(container.querySelector('[data-slot="loading-state"]')).not.toBeNull();
    expect(sw()).toBeNull();
    h.q = { data: undefined, isPending: false, error: new Error("x"), refetch: vi.fn() };
    show();
    expect(container.querySelector('[data-slot="error-state"]')).not.toBeNull();
    expect(sw()).toBeNull();
  });

  it("renders nothing with no store connected", () => {
    h.q = { data: undefined, isPending: false, error: Object.assign(new Error("x"), { code: "NO_STORE_CONNECTED" }), refetch: vi.fn() };
    show();
    expect(container.innerHTML).toBe("");
  });

  it("renders nothing when the read is 404 or 501", () => {
    for (const status of [404, 501]) {
      h.q = { data: undefined, isPending: false, error: Object.assign(new Error("x"), { status }), refetch: vi.fn() };
      show();
      expect(container.innerHTML).toBe("");
    }
  });

  it("Cancel on the confirm does not save", () => {
    show();
    act(() => sw().click());
    act(() => btn("Cancel")!.click());
    expect(h.save.mutate).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("Switch the Offers Engine off?");
  });

  it("the confirm always carries the fixed off sentence", () => {
    show();
    act(() => sw().click());
    expect(container.textContent).toContain(OFF_LINE);
  });

  it("says 1 Peak, not 1 Peaks", () => {
    show();
    expect(container.textContent).toMatch(/each one1 Peak(?!s)/);
  });

  it("while off, always leads with the off sentence, then the api's offLine", () => {
    h.q = { ...h.q, data: off };
    show();
    expect(container.textContent).toContain(`${OFF_LINE_FALLBACK} ${OFF_LINE}`);
  });

  it("falls back to the off sentence alone when offLine is null", () => {
    h.q = { ...h.q, data: { ...off, offLine: null } };
    show();
    expect(container.textContent).toContain(OFF_LINE_FALLBACK);
    expect(container.textContent).not.toContain("null");
  });

  it("a 403 on save shows the owner-only sentence, not the save error", () => {
    h.save = { ...h.save, isError: true, error: Object.assign(new Error("x"), { status: 403 }) } as typeof h.save;
    show();
    expect(container.textContent).toContain(OWNER_ONLY_LINE);
    expect(container.textContent).not.toContain(SAVE_ERROR);
  });

  it("remounts the own-budget row when the store or org switches", () => {
    show();
    expect(h.mounts).toBe(1);
    show();
    expect(h.mounts).toBe(1);
    h.ids = { orgId: "o1", merchantId: "m2" };
    show();
    expect(h.mounts).toBe(2);
    h.ids = { orgId: "o2", merchantId: "m2" };
    show();
    expect(h.mounts).toBe(3);
  });
});
