// @vitest-environment jsdom
/**
 * Settings > Billing, flows only a render can get wrong:
 *  1. the checkout return KEEPS ?checkout / session_id / addedBusiness until the arrival has finished (a reload during the wait still arrives), and a sessionStorage marker per session id stops the remount the business switch causes from confirming twice;
 *  2. the invoice details' saved baseline is the PUT's own answer, applied before "dirty" clears, and a refetch never overwrites what is typed while it is in flight.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const BIZ = "6650000000000000000000c9";
const h = vi.hoisted(() => ({
  searchAtArrival: null as string | null,
  arrive: vi.fn(),
  arrival: null as null | { resolve: () => void },
  card: null as unknown,
  confirm: vi.fn(),
  profile: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
  mutate: vi.fn(),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api", () => ({ api: { post: (...a: unknown[]) => h.confirm(...a) }, ApiError: class extends Error {} }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (d: string) => d, formatNumber: (n: number) => String(n) }) }));
vi.mock("@/components/dashboard/page-shell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, PageHeader: () => null }));
vi.mock("@/components/console/confirm-action", () => ({
  ConfirmAction: (p: { open: boolean; title: string; what: string; stops: string; cancelLabel: string }) =>
    p.open ? <div data-slot="confirm">{[p.title, p.what, p.stops, p.cancelLabel].join(" | ")}</div> : null,
}));
vi.mock("@/components/console/page-states", () => ({ ErrorState: () => <p>error</p> }));
vi.mock("@/components/upgrade/upgrade-plan-dialog", () => ({ UpgradePlanDialog: () => null }));
vi.mock("@/components/dashboard/keyed-by-business", () => ({ KeyedByBusiness: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/hooks/use-dashboard-org", () => ({ useDashboardOrg: () => ({ data: {} }) }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleAbilities: () => ({}) }));
vi.mock("@/lib/role-abilities", () => ({ roleNote: () => null }));
vi.mock("@/hooks/use-added-business-arrival", () => ({
  useAddedBusinessArrival: () => async (a: unknown) => {
    h.searchAtArrival = window.location.search;
    h.arrive(a);
    // the arrival is a wait: it ends when the test says so
    await new Promise<void>((resolve) => {
      h.arrival = { resolve };
    });
  },
}));
vi.mock("@/hooks/use-billing-summary", () => ({
  BILLING_SUMMARY_KEY: "s",
  BILLING_ORDERS_KEY: "o",
  useBillingSummary: () => ({ data: undefined, isError: false }),
  useBillingOrders: () => ({ data: [], isError: false }),
}));
vi.mock("@/lib/api/payment-method", () => ({ PAYMENT_METHOD_KEY: "pm" }));
vi.mock("@/lib/api/billing-settings", () => ({
  SUBSCRIPTION_CARD_KEY: "c",
  INVOICES_KEY: "i",
  BILLING_PROFILE_KEY: "p",
  useSubscriptionCard: () => ({ isPending: false, isError: false, data: h.card, refetch: vi.fn() }),
  useBillingProfile: () => h.profile,
  useInvoices: () => ({}),
  useSaveBillingProfile: () => ({ mutate: (...a: unknown[]) => h.mutate(...a), isPending: false }),
  useCancelSubscription: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/general-rules", async (orig) => ({ ...(await orig<typeof import("@/lib/general-rules")>()), useGeneralRules: () => ({ data: [] }) }));
vi.mock("./_components/subscription-card", () => ({ SubscriptionCard: () => null }));
vi.mock("./_components/payment-method-card", () => ({ PaymentMethodCard: () => null }));
vi.mock("./_components/invoices-card", () => ({ InvoicesCard: () => null }));
vi.mock("./_components/invoice-details-card", async (orig) => {
  const real = await orig<typeof import("./_components/invoice-details-card")>();
  return {
    ...real,
    InvoiceDetailsCard: ({ value, onChange }: { value: { legalName: string; taxNumber: string; billingEmail: string }; onChange: (v: { legalName: string; taxNumber: string; billingEmail: string }) => void }) => (
      <input aria-label="legal" value={value.legalName} onChange={(e) => onChange({ ...value, legalName: e.target.value })} />
    ),
  };
});

const { default: BillingPage } = await import("./page");
const { resetArrivals } = await import("@/lib/checkout-arrival");

const view = (legalName: string) => ({ billingProfile: { legalName }, tax: { country: "IN", label: "GSTIN", number: null } });

function mount() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(<BillingPage />));
  return { host, root, rerender: () => act(() => root.render(<BillingPage />)), done: () => act(() => root.unmount()) };
}
const typeInto = (host: HTMLElement, text: string) => {
  const input = host.querySelector("input[aria-label=legal]") as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    set.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const saveButton = (host: HTMLElement) => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Save")) as HTMLButtonElement;

const PLAN_CARD = { plan: { name: "Growth", renewsAt: null }, addOns: [], billedBy: "web", cancelProductKey: null, canCancel: false };

beforeEach(() => {
  h.card = PLAN_CARD;
  h.arrival = null;
  window.sessionStorage.clear();
  resetArrivals();
  h.searchAtArrival = null;
  h.arrive.mockClear();
  h.confirm.mockReset();
  h.mutate.mockReset();
  h.profile = { data: view("Old Ltd"), isLoading: false, isError: false, refetch: vi.fn() };
  window.history.replaceState({}, "", "/dashboard/settings/billing");
});

const RETURN = `/dashboard/settings/billing?checkout=success&session_id=cs_1&addedBusiness=${BIZ}&keep=1`;

describe("the checkout return", () => {
  it("★keeps checkout, session_id and addedBusiness in the URL while the arrival waits (a reload then still arrives), and strips them once it has finished", async () => {
    window.history.replaceState({}, "", RETURN);
    const { done } = mount();
    await act(async () => {});
    expect(h.arrive).toHaveBeenCalledTimes(1);
    expect(h.arrive).toHaveBeenCalledWith({ businessId: BIZ, sessionId: "cs_1" });
    // mid-wait the params are still there
    expect(window.location.search).toMatch(/session_id=cs_1/);
    expect(window.location.search).toContain("addedBusiness=");
    await act(async () => h.arrival!.resolve());
    expect(window.location.search).not.toMatch(/checkout|session_id|addedBusiness/);
    expect(window.location.search).toContain("keep=1");
    done();
  });

  it("★a remount while the arrival is running (the business switch remounts the page) does not run it, nor confirm, a second time", async () => {
    window.history.replaceState({}, "", RETURN);
    const first = mount();
    await act(async () => {});
    first.done();
    const second = mount();
    await act(async () => {});
    expect(h.arrive).toHaveBeenCalledTimes(1);
    expect(h.confirm).not.toHaveBeenCalled();
    second.done();
  });

  it("★a RELOAD during the wait (nothing running in the new page load, the marker says started) arrives again", async () => {
    window.history.replaceState({}, "", RETURN);
    const first = mount();
    await act(async () => {});
    first.done();
    resetArrivals(); // a reload empties the page's memory; sessionStorage keeps the marker
    const second = mount();
    await act(async () => {});
    expect(h.arrive).toHaveBeenCalledTimes(2);
    second.done();
  });

  it("a finished arrival is not run again: the marker says done, and only the address bar is cleaned", async () => {
    window.history.replaceState({}, "", RETURN);
    const first = mount();
    await act(async () => {});
    await act(async () => h.arrival!.resolve());
    first.done();
    window.history.replaceState({}, "", RETURN);
    const second = mount();
    await act(async () => {});
    expect(h.arrive).toHaveBeenCalledTimes(1);
    expect(window.location.search).not.toMatch(/session_id/);
    second.done();
  });
});

describe("the cancel confirm follows its target", () => {
  const openConfirm = (host: HTMLElement) => {
    const btn = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Cancel subscription")) as HTMLButtonElement;
    act(() => btn.click());
    return host.querySelector('[data-slot="confirm"]')?.textContent ?? "";
  };
  it("★the base subscription: its own words and its renewal date, never an add-on's end date", () => {
    h.card = { plan: { name: "Growth", renewsAt: "2027-01-10" }, addOns: [{ productKey: "x", name: "Extra seats", state: "active", endsAt: "2026-02-02" }], billedBy: "web", cancelProductKey: "growth", canCancel: true };
    const { host, done } = mount();
    const text = openConfirm(host);
    expect(text).toContain("Cancel Growth?");
    expect(text).toContain("2027-01-10");
    expect(text).not.toContain("2026-02-02");
    expect(text).toContain("Keep my subscription");
    done();
  });
  it("★an add-on target: the add-on's name, wording and its own end date", () => {
    h.card = { plan: { name: "Growth", renewsAt: "2027-01-10" }, addOns: [{ productKey: "seats", name: "Extra seats", state: "active", endsAt: "2026-02-02" }], billedBy: "web", cancelProductKey: "seats", canCancel: true };
    const { host, done } = mount();
    const text = openConfirm(host);
    expect(text).toContain("Cancel Extra seats?");
    expect(text).toContain("2026-02-02");
    expect(text).not.toContain("2027-01-10");
    expect(text).toContain("Keep the add-on");
    done();
  });
});

describe("the invoice details' baseline", () => {
  it("is the PUT's answer: Save is not offered again for what was just saved, while the refetch is still in flight (the query still holds the old value)", () => {
    const { host, done } = mount();
    typeInto(host, "New Ltd");
    expect(saveButton(host).disabled).toBe(false);
    act(() => saveButton(host).click());
    expect(h.mutate).toHaveBeenCalledTimes(1);
    const [body, opts] = h.mutate.mock.calls[0] as [Record<string, string>, { onSuccess: (r: unknown) => void }];
    expect(body).toEqual({ legalName: "New Ltd" });
    act(() => opts.onSuccess(view("New Ltd")));
    expect((host.querySelector("input[aria-label=legal]") as HTMLInputElement).value).toBe("New Ltd");
    expect(saveButton(host).disabled).toBe(true);
    done();
  });

  it("★typing while the save is in flight is never overwritten by its answer: the form keeps the newer text and Save stays on for it", () => {
    const { host, done } = mount();
    typeInto(host, "New Ltd");
    act(() => saveButton(host).click());
    const [, opts] = h.mutate.mock.calls[0] as [unknown, { onSuccess: (r: unknown) => void }];
    typeInto(host, "Newer Ltd");
    act(() => opts.onSuccess(view("New Ltd")));
    expect((host.querySelector("input[aria-label=legal]") as HTMLInputElement).value).toBe("Newer Ltd");
    expect(saveButton(host).disabled).toBe(false);
    done();
  });

  it("a refetch that lands while the person is typing does not overwrite the typing", () => {
    const { host, rerender, done } = mount();
    typeInto(host, "Typing Ltd");
    h.profile = { ...h.profile, data: view("Refetched Ltd") };
    rerender();
    expect((host.querySelector("input[aria-label=legal]") as HTMLInputElement).value).toBe("Typing Ltd");
    done();
  });
});
