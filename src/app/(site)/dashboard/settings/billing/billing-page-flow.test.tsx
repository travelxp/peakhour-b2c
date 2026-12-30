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
  rulesQ: { data: [] as unknown[] | undefined, isError: false },
  auth: { org: { _id: "o1" } as unknown, business: { _id: "b1" } as unknown, isLoading: false },
  cardState: { isLoading: false, isPending: false, isError: false },
  price: { data: null as unknown, isError: false, refetch: vi.fn() },
  toast: vi.fn(),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: h.toast, error: vi.fn() } }));
vi.mock("@/hooks/use-price-change", () => ({ PRICE_CHANGE_KEY: "pc", usePriceChange: () => h.price }));
vi.mock("next/dynamic", () => ({
  default: () =>
    function Notice(p: { change: { headline: string }; cancel?: { label: string; open: () => void } }) {
      return (
        <div data-slot="price-change">
          {p.change.headline}
          {p.cancel ? <button onClick={p.cancel.open}>offer: {p.cancel.label}</button> : null}
        </div>
      );
    },
}));
vi.mock("@/lib/api", () => ({ api: { post: (...a: unknown[]) => h.confirm(...a) }, ApiError: class extends Error {} }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (d: string) => d, formatDateOrNull: (d: string | null) => d || null, formatNumber: (n: number) => String(n) }) }));
vi.mock("@/components/dashboard/page-shell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, PageHeader: () => null }));
vi.mock("@/components/console/confirm-action", () => ({
  ConfirmAction: (p: { open: boolean; title: string; what: string; stops: string; cancelLabel: string }) =>
    p.open ? <div data-slot="confirm">{[p.title, p.what, p.stops, p.cancelLabel].join(" | ")}</div> : null,
}));
vi.mock("@/components/console/page-states", () => ({ ErrorState: ({ what, onRetry }: { what: string; onRetry?: () => void }) => <p data-slot="card-error">error {what}<button onClick={onRetry}>Try again</button></p>, EmptyState: ({ title }: { title: string }) => <p data-slot="no-business">{title}</p> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => h.auth }));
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
  useSubscriptionCard: () => ({ ...h.cardState, data: h.card, refetch: vi.fn() }),
  useBillingProfile: () => h.profile,
  useInvoices: () => ({}),
  useSaveBillingProfile: () => ({ mutate: (...a: unknown[]) => h.mutate(...a), isPending: false }),
  useCancelSubscription: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/general-rules", async (orig) => ({ ...(await orig<typeof import("@/lib/general-rules")>()), useGeneralRules: () => h.rulesQ }));
vi.mock("./_components/subscription-card", () => ({ SubscriptionCard: () => <i data-slot="subscription-card" /> }));
vi.mock("./_components/payment-method-card", () => ({ PaymentMethodCard: () => null }));
vi.mock("./_components/invoices-card", () => ({ InvoicesCard: () => null }));
vi.mock("./_components/invoice-details-card", async (orig) => {
  const real = await orig<typeof import("./_components/invoice-details-card")>();
  return {
    ...real,
    InvoiceDetailsCard: ({ value, onChange, freeVat, notice }: { value: { legalName: string; taxNumber: string; billingEmail: string }; onChange: (v: { legalName: string; taxNumber: string; billingEmail: string }) => void; freeVat?: boolean; notice?: string | null }) => (
      <div data-free-vat={String(!!freeVat)}>
        <input aria-label="legal" value={value.legalName} onChange={(e) => onChange({ ...value, legalName: e.target.value })} />
        <input aria-label="tax" value={value.taxNumber} onChange={(e) => onChange({ ...value, taxNumber: e.target.value })} />
        {notice ? <p data-slot="notice">{notice}</p> : null}
      </div>
    ),
  };
});

const { default: BillingPage } = await import("./page");
const { resetArrivals } = await import("@/lib/checkout-arrival");
const { approvalStarted, awaitingProvider } = await import("@/lib/price-approval-return");

const view = (legalName: string) => ({ billingProfile: { legalName }, tax: { country: "IN", label: "GSTIN", number: null } });

function mount() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(<BillingPage />));
  return { host, root, rerender: () => act(() => root.render(<BillingPage />)), done: () => act(() => root.unmount()) };
}
const typeInto = (host: HTMLElement, text: string, label = "legal") => {
  const input = host.querySelector(`input[aria-label=${label}]`) as HTMLInputElement;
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
  h.auth = { org: { _id: "o1" }, business: { _id: "b1" }, isLoading: false };
  h.cardState = { isLoading: false, isPending: false, isError: false };
  h.arrival = null;
  window.sessionStorage.clear();
  resetArrivals();
  h.searchAtArrival = null;
  h.arrive.mockClear();
  h.confirm.mockReset();
  h.mutate.mockReset();
  h.price = { data: null, isError: false, refetch: vi.fn() };
  h.toast.mockClear();
  h.profile = { data: view("Old Ltd"), isLoading: false, isError: false, refetch: vi.fn() };
  h.rulesQ = { data: [], isError: false };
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
    const btn = [...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Cancel ") && !b.textContent.includes("Keep")) as HTMLButtonElement;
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

describe("a country with no rule here (Germany) on Billing", () => {
  const IN_RULE = { code: "IN", name: "India", postalLabel: "PIN code", postalExample: "682036", postalPattern: "^[0-9]{6}$", regionLabel: "State", regions: [], taxId: { kind: "gstin", field: "gstin", label: "GSTIN", example: "32AAKCT4417M1Z6", pattern: "^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$", hint: "h" } };
  const german = { billingProfile: { legalName: "Haus GmbH" }, tax: { country: "DE", label: null, number: "DE123456789", notice: null } };
  it("★a German business gets the free VAT number field, and Save sends it as `vatId` (never `taxNumber`)", async () => {
    h.rulesQ = { data: [IN_RULE], isError: false };
    h.profile = { data: german, isLoading: false, isError: false, refetch: vi.fn() };
    const { host, done } = mount();
    expect(host.querySelector("[data-free-vat]")?.getAttribute("data-free-vat")).toBe("true");
    typeInto(host, "DE987654321", "tax");
    act(() => saveButton(host).click());
    expect(h.mutate).toHaveBeenCalledTimes(1);
    expect(h.mutate.mock.calls[0]![0]).toEqual({ vatId: "DE987654321" });
    done();
  });
  it("an Indian business keeps the GSTIN path: no free VAT field, and Save sends `taxNumber`", () => {
    h.rulesQ = { data: [IN_RULE], isError: false };
    h.profile = { data: { billingProfile: { legalName: "Old Ltd" }, tax: { country: "IN", label: "GSTIN", number: null } }, isLoading: false, isError: false, refetch: vi.fn() };
    const { host, done } = mount();
    expect(host.querySelector("[data-free-vat]")?.getAttribute("data-free-vat")).toBe("false");
    typeInto(host, "32AAKCT4417M1Z6", "tax");
    act(() => saveButton(host).click());
    expect(h.mutate.mock.calls[0]![0]).toEqual({ taxNumber: "32AAKCT4417M1Z6" });
    done();
  });
  it("★the rules FAILED to load: India still has its static rule (so no free VAT field), Germany is still free VAT, and the mismatch notice from the api is shown", () => {
    h.rulesQ = { data: undefined, isError: true };
    h.profile = { data: { billingProfile: { legalName: "Old Ltd" }, tax: { country: "IN", label: "GSTIN", number: "27AAKCT4417M1Z6", notice: "Your GSTIN is for Maharashtra. Add the GSTIN for Karnataka." } }, isLoading: false, isError: false, refetch: vi.fn() };
    const a = mount();
    expect(a.host.querySelector("[data-free-vat]")?.getAttribute("data-free-vat")).toBe("false");
    expect(a.host.querySelector('[data-slot="notice"]')?.textContent).toBe("Your GSTIN is for Maharashtra. Add the GSTIN for Karnataka.");
    a.done();
    h.profile = { data: german, isLoading: false, isError: false, refetch: vi.fn() };
    const b = mount();
    expect(b.host.querySelector("[data-free-vat]")?.getAttribute("data-free-vat")).toBe("true");
    b.done();
  });
});

describe("the subscription read's own states (round 11)", () => {
  it("★a read in flight is the spinner; a DISABLED (never started) read is not: with no business open the page says so instead of spinning for ever", () => {
    h.card = undefined;
    h.cardState = { isLoading: true, isPending: true, isError: false };
    let m = mount();
    expect(m.host.querySelector("[role=status]")).not.toBeNull();
    m.done();
    h.auth = { org: { _id: "o1" }, business: null, isLoading: false };
    h.cardState = { isLoading: false, isPending: true, isError: false };
    m = mount();
    expect(m.host.querySelector("[role=status]")).toBeNull();
    expect(m.host.querySelector("[data-slot=no-business]")).not.toBeNull();
    m.done();
  });

  it("★a query that is pending but NOT reading (disabled) with a business open is no spinner either", () => {
    h.card = undefined;
    h.cardState = { isLoading: false, isPending: true, isError: false };
    const m = mount();
    expect(m.host.querySelector("[role=status]")).toBeNull();
    m.done();
  });

  it("while sign-in has not settled it is the spinner, never the no-business state", () => {
    h.card = undefined;
    h.auth = { org: null, business: null, isLoading: true };
    h.cardState = { isLoading: false, isPending: true, isError: false };
    const m = mount();
    expect(m.host.querySelector("[role=status]")).not.toBeNull();
    expect(m.host.querySelector("[data-slot=no-business]")).toBeNull();
    m.done();
  });

  it("★a failed BACKGROUND refresh keeps the card it already has; the error shows only when there is nothing to show", () => {
    h.cardState = { isLoading: false, isPending: false, isError: true };
    let m = mount();
    expect(m.host.querySelector("[data-slot=subscription-card]")).not.toBeNull();
    expect(m.host.querySelector("[data-slot=card-error]")).toBeNull();
    m.done();
    h.card = undefined;
    m = mount();
    expect(m.host.querySelector("[data-slot=subscription-card]")).toBeNull();
    expect(m.host.querySelector("[data-slot=card-error]")).not.toBeNull();
    m.done();
  });

  it("the page-level Cancel button names its target: an add-on's name when the api's target is an add-on", () => {
    h.card = { ...PLAN_CARD, cancelProductKey: "addon_x", canCancel: true, addOns: [{ productKey: "addon_x", name: "Extra seats", endsAt: null, state: "active", billedBy: "web" }] };
    let m = mount();
    expect([...m.host.querySelectorAll("button")].some((b) => b.textContent === "Cancel Extra seats")).toBe(true);
    m.done();
    h.card = { ...PLAN_CARD, cancelProductKey: "growth", canCancel: true };
    m = mount();
    expect([...m.host.querySelectorAll("button")].some((b) => b.textContent === "Cancel subscription")).toBe(true);
    m.done();
  });
});

describe("a change to the price", () => {
  const change = { id: "m1", productKey: "growth", headline: "HEADLINE" };
  const slot = (host: HTMLElement) => host.querySelector('[data-slot="price-change"]');
  it("★a failed read is said, with a retry; no change shows nothing", () => {
    const none = mount();
    expect(slot(none.host)).toBeNull();
    expect(none.host.querySelector('[data-slot="card-error"]')).toBeNull();
    none.done();
    h.price = { data: undefined, isError: true, refetch: vi.fn() };
    const { host, done } = mount();
    expect(host.textContent).toContain("error changes to your price");
    act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Try again")!.click());
    expect(h.price.refetch).toHaveBeenCalled();
    done();
  });
  it("offers the page's own cancel, opening its confirm, only to who may and only for that line", () => {
    h.price = { data: change, isError: false, refetch: vi.fn() };
    h.card = { plan: { name: "Growth", renewsAt: "2027-01-10" }, addOns: [], billedBy: "web", cancelProductKey: "growth", canCancel: true };
    const { host, done } = mount();
    act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "offer: Cancel subscription")!.click());
    expect(host.querySelector('[data-slot="confirm"]')!.textContent).toContain("Cancel Growth?");
    done();
    h.card = { plan: { name: "Growth", renewsAt: null }, addOns: [], billedBy: "web", cancelProductKey: "growth", canCancel: false };
    const editor = mount();
    expect(slot(editor.host)!.textContent).toBe("HEADLINE");
    editor.done();
  });
  it("★back from a redirecting provider it never says the subscription is now active", async () => {
    approvalStarted("m1");
    window.history.replaceState({}, "", "/dashboard/settings/billing?checkout=success&session_id=cs_9");
    h.confirm.mockResolvedValue({ activated: true });
    const { done } = mount();
    await act(async () => {});
    expect(h.confirm).toHaveBeenCalled();
    expect(h.toast).not.toHaveBeenCalled();
    expect(awaitingProvider("m1")).toBe(true);
    done();
  });
  it("any other purchase is still told", async () => {
    window.history.replaceState({}, "", "/dashboard/settings/billing?checkout=success&session_id=cs_8");
    h.confirm.mockResolvedValue({ activated: true });
    const { done } = mount();
    await act(async () => {});
    expect(h.toast).toHaveBeenCalled();
    done();
  });
});
