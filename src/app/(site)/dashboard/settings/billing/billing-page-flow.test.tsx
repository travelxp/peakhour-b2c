// @vitest-environment jsdom
/**
 * Settings > Billing, two flows only a render can get wrong:
 *  1. the checkout return strips ?checkout / session_id / addedBusiness BEFORE it switches business (the switch remounts the page, and a page that still sees them confirms the payment twice);
 *  2. the invoice details' saved baseline is the PUT's own answer, applied before "dirty" clears, and a refetch never overwrites what is typed while it is in flight.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const BIZ = "6650000000000000000000c9";
const h = vi.hoisted(() => ({
  searchAtArrival: null as string | null,
  arrive: vi.fn(),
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
vi.mock("@/components/console/confirm-action", () => ({ ConfirmAction: () => null }));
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
  useSubscriptionCard: () => ({ isPending: false, isError: false, data: { plan: { name: "Growth", renewsAt: null }, addOns: [], billedBy: "web", cancelProductKey: null, canCancel: false }, refetch: vi.fn() }),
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

beforeEach(() => {
  h.searchAtArrival = null;
  h.arrive.mockClear();
  h.confirm.mockReset();
  h.mutate.mockReset();
  h.profile = { data: view("Old Ltd"), isLoading: false, isError: false, refetch: vi.fn() };
  window.history.replaceState({}, "", "/dashboard/settings/billing");
});

describe("the checkout return", () => {
  it("★strips checkout, session_id and addedBusiness from the URL BEFORE the business is switched, so the remount cannot confirm twice", async () => {
    window.history.replaceState({}, "", `/dashboard/settings/billing?checkout=success&session_id=cs_1&addedBusiness=${BIZ}&keep=1`);
    const { done } = mount();
    await act(async () => {});
    expect(h.arrive).toHaveBeenCalledTimes(1);
    expect(h.arrive).toHaveBeenCalledWith({ businessId: BIZ, sessionId: "cs_1" });
    // what the page saw in the address bar at the moment it switched
    expect(h.searchAtArrival).not.toMatch(/checkout|session_id|addedBusiness/);
    expect(h.searchAtArrival).toContain("keep=1");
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
