// @vitest-environment jsdom
/**
 * The General form's STATE: what a refetch does, what a member may save, and what the business zone says when nobody chose one.
 * WHAT ONLY THESE TESTS CAN GET WRONG: a background refetch switching Save on (or putting a value back over an edit), a member being unable to save their own number format, and the browser's zone
 * standing in for the business's.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { DashboardOrgPlanSummary } from "@/hooks/use-dashboard-org";
import type { GeneralCountryRule } from "@/lib/general-rules";

const h = vi.hoisted(() => ({ put: vi.fn(async () => ({})), post: vi.fn(async () => ({ grounded: true, productCount: 12, businessCategory: "food_beverage" })), updateProfile: vi.fn(async () => ({})), prefs: {} as Record<string, string>, name: "Tara" as string | undefined, toastSuccess: vi.fn() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { name: h.name, preferences: h.prefs }, refreshUser: vi.fn(async () => undefined), business: { _id: "biz-1" } }) }));
vi.mock("@/lib/auth", () => ({ updateProfile: h.updateProfile }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { put: h.put, post: h.post, get: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: h.toastSuccess } }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no ResizeObserver or pointer capture, which the Radix switch and select use
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const { GeneralForm } = await import("./general-form");

const IN: GeneralCountryRule = {
  code: "IN", name: "India", postalLabel: "PIN code", postalExample: "682036", postalPattern: "^[1-9][0-9]{5}$", regionLabel: "State", regions: [{ code: "32", name: "Kerala" }],
  taxId: { kind: "gstin", field: "gstin", label: "GSTIN", example: "32AAKCT4417M1Z6", pattern: "^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$", hint: "" },
};

const org = (over: Partial<DashboardOrgPlanSummary> = {}): DashboardOrgPlanSummary =>
  ({
    name: "Table Story", websiteUrl: null, taxonomy: { sectors: [] }, location: { country: "IN" }, address: { line1: "14 Avenue", city: "Kochi", region: "Kerala", postalCode: "682036", country: "IN" },
    canEditGeneral: true, contact: { phone: null, phoneMasked: null, email: null }, invoiceDetails: { legalName: null, taxNumber: null, taxLabel: "GSTIN", billingEmail: null },
    businessTimeZone: { timeZone: "Asia/Kolkata", chosen: true }, ...over,
  }) as DashboardOrgPlanSummary;

let root: Root;
let host: HTMLElement;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  h.put.mockClear();
  h.post.mockClear();
  h.updateProfile.mockClear();
  h.prefs = {};
  h.name = "Tara";
  h.toastSuccess.mockClear();
});

function mount(o: DashboardOrgPlanSummary) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const qc = new QueryClient();
  const draw = (x: DashboardOrgPlanSummary) =>
    root.render(
      <QueryClientProvider client={qc}>
        <GeneralForm org={x} rules={[IN]} currency="INR" businessName="Table Story" onSaved={() => undefined} categoryLabel="Food & Beverage" canChangeCategory />
      </QueryClientProvider>,
    );
  act(() => draw(o));
  return { rerender: (x: DashboardOrgPlanSummary) => act(() => draw(x)) };
}
const save = () => [...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) as HTMLButtonElement;
const nameInput = () => host.querySelector('input[id$="-name"]') as HTMLInputElement;
function type(el: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("a refetch", () => {
  it("never switches Save on, and shows another admin's change while nothing was edited", () => {
    const m = mount(org());
    expect(save().disabled).toBe(true);
    m.rerender(org({ name: "Table Story Kochi" })); // another admin renamed it
    expect(save().disabled).toBe(true);
    expect(nameInput().value).toBe("Table Story Kochi");
  });
  it("never puts a value back over an edit, and the edit stays the only thing that would be sent", () => {
    const m = mount(org());
    type(nameInput(), "My edit");
    expect(save().disabled).toBe(false);
    m.rerender(org({ name: "Someone else", invoiceDetails: { legalName: "Their Ltd", taxNumber: null, taxLabel: "GSTIN", billingEmail: null } }));
    expect(nameInput().value).toBe("My edit");
    expect(save().disabled).toBe(false);
    act(() => save().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    return Promise.resolve().then(() => {
      // only the name was changed by this person: the legal name another admin set is not in the request
      expect(h.put).toHaveBeenCalledWith("/v1/dashboard/org", { name: "My edit" });
    });
  });
});

describe("a member (below admin)", () => {
  it("can save their own number format: Save is on and the submit runs", async () => {
    mount(org({ canEditGeneral: false }));
    expect(save().disabled).toBe(true);
    const sw = host.querySelector('button[role="switch"]') as HTMLButtonElement;
    act(() => sw.click());
    expect(save().disabled).toBe(false);
    await act(async () => {
      save().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(h.updateProfile).toHaveBeenCalledTimes(1);
    expect(h.put).not.toHaveBeenCalled(); // nothing of the business is written by a member
  });
});

describe("the business time zone", () => {
  it("is empty when none can be read, never the browser's zone", () => {
    mount(org({ businessTimeZone: { timeZone: null, chosen: false } }));
    const zone = host.querySelector('button[role="combobox"][aria-label="Time zone"]') as HTMLElement;
    expect(zone.textContent).toContain("Choose a time zone");
  });
});

describe("the Indian number format", () => {
  it("can be switched OFF: the request carries numberFormat null, so the stored en-IN is removed", async () => {
    h.prefs = { numberFormat: "en-IN", dateFormat: "DD/MM/YYYY" };
    mount(org());
    const sw = host.querySelector('button[role="switch"]') as HTMLButtonElement;
    expect(sw.getAttribute("aria-checked")).toBe("true");
    act(() => sw.click());
    expect(save().disabled).toBe(false);
    await act(async () => {
      save().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(h.updateProfile).toHaveBeenCalledTimes(1);
    const sent = (h.updateProfile.mock.calls[0] as unknown as [{ preferences: Record<string, unknown> }])[0].preferences;
    expect(sent.numberFormat).toBeNull();
    expect(sent.dateFormat).toBe("DD/MM/YYYY");
  });
  it("with no name on file the business details still save and ONLY the number format is reported: never a false Saved", async () => {
    h.name = undefined;
    mount(org());
    type(nameInput(), "Table Story Kochi");
    act(() => (host.querySelector('button[role="switch"]') as HTMLButtonElement).click());
    await act(async () => {
      save().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(h.put).toHaveBeenCalledWith("/v1/dashboard/org", { name: "Table Story Kochi" });
    expect(h.updateProfile).not.toHaveBeenCalled();
    expect(h.toastSuccess).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/business details were saved\. The number format was not: Add your name/);
  });
  it("only the number format with no name writes nothing and says why", async () => {
    h.name = undefined;
    mount(org());
    act(() => (host.querySelector('button[role="switch"]') as HTMLButtonElement).click());
    await act(async () => {
      save().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(h.put).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/^Add your name/);
  });
  it("a number format that fails after the business details saved names the part that saved, and a second Save does not send the business details again", async () => {
    h.updateProfile.mockRejectedValueOnce(new Error("profile down"));
    mount(org());
    type(nameInput(), "Table Story Kochi");
    act(() => (host.querySelector('button[role="switch"]') as HTMLButtonElement).click());
    await act(async () => {
      save().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(h.put).toHaveBeenCalledTimes(1);
    expect(h.toastSuccess).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/business details were saved/);
    // the baseline moved: the name is no longer pending, only the number format is
    await act(async () => {
      save().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(h.put).toHaveBeenCalledTimes(1);
    expect(h.updateProfile).toHaveBeenCalledTimes(2);
  });
  it("the tax number is sent only when the person typed in its field", async () => {
    mount(org({ invoiceDetails: { legalName: null, taxNumber: "32AAKCT4417M1Z6", taxNumbers: { gstin: "32AAKCT4417M1Z6" }, taxLabel: "GSTIN", billingEmail: null } }));
    type(nameInput(), "Renamed");
    await act(async () => {
      save().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(h.put).toHaveBeenLastCalledWith("/v1/dashboard/org", { name: "Renamed" });
    type(host.querySelector('input[id$="-taxNumber"]') as HTMLInputElement, "32AAKCT4417M1Z7");
    expect(save().disabled).toBe(false);
  });
  it("always draws the second street line, and the footer says what applies to all businesses", () => {
    mount(org());
    expect(host.querySelector('input[id$="-street2"]')).not.toBeNull();
    expect(host.textContent).toContain("Legal name applies to all your businesses; everything else to Table Story only.");
  });
  it("switched on sends en-IN", async () => {
    mount(org());
    act(() => (host.querySelector('button[role="switch"]') as HTMLButtonElement).click());
    await act(async () => {
      save().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect((h.updateProfile.mock.calls[0] as unknown as [{ preferences: Record<string, unknown> }])[0].preferences.numberFormat).toBe("en-IN");
  });
});

describe("what the old page had, carried over", () => {
  it("shows the category with its Edit link, and an editable Type that is sent when changed", async () => {
    mount(org({ businessType: "Spice shop" } as Partial<DashboardOrgPlanSummary>));
    const row = host.querySelector('[data-testid="category-row"]') as HTMLElement;
    expect(row.textContent).toContain("Food & Beverage");
    expect(row.querySelector("a")?.getAttribute("href")).toBe("/dashboard/growth/campaigns/audiences/business");
    const typeInput = host.querySelector('input[id$="-businessType"]') as HTMLInputElement;
    expect(typeInput.value).toBe("Spice shop");
    type(typeInput, "Tea merchant");
    await act(async () => {
      save().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(h.put).toHaveBeenCalledWith("/v1/dashboard/org", { businessType: "Tea merchant" });
  });
  it("Re-scan my catalogue asks first, then posts reground-catalog; a member does not see it", async () => {
    mount(org());
    const open = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Re-scan my catalogue")) as HTMLButtonElement;
    act(() => open.click());
    expect(h.post).not.toHaveBeenCalled();
    const confirm = [...document.body.querySelectorAll("button")].find((b) => b.textContent === "Re-scan") as HTMLButtonElement;
    await act(async () => confirm.click());
    expect(h.post).toHaveBeenCalledWith("/v1/dashboard/reground-catalog");
    act(() => root.unmount());
    host.remove();
    mount(org({ canEditGeneral: false }));
    expect([...host.querySelectorAll("button")].some((b) => b.textContent?.includes("Re-scan"))).toBe(false);
  });
});
