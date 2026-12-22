import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { DashboardOrgPlanSummary } from "@/hooks/use-dashboard-org";
import type { GeneralCountryRule } from "@/lib/general-rules";

const h = vi.hoisted(() => ({ prefs: undefined as undefined | Record<string, string> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { name: "Tara", preferences: h.prefs }, refreshUser: vi.fn(), business: { _id: "biz-1" } }) }));
vi.mock("@/lib/auth", () => ({ updateProfile: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { GeneralForm } = await import("./general-form");

const IN: GeneralCountryRule = {
  code: "IN", name: "India", postalLabel: "PIN code", postalExample: "682036", postalPattern: "^[1-9][0-9]{5}$", regionLabel: "State",
  regions: [{ code: "32", name: "Kerala" }],
  taxId: { kind: "gstin", field: "gstin", label: "GSTIN", example: "32AAKCT4417M1Z6", pattern: "^x$", hint: "15 characters." },
};
const US: GeneralCountryRule = { code: "US", name: "United States", postalLabel: "ZIP code", postalExample: "94103", postalPattern: "^[0-9]{5}$", regionLabel: "State", regions: [{ code: "TX", name: "Texas" }], taxId: null };

const org = (over: Partial<DashboardOrgPlanSummary> = {}): DashboardOrgPlanSummary =>
  ({
    name: "Table Story · Kochi", websiteUrl: null, taxonomy: { sectors: [] }, location: { country: "IN" }, address: { line1: "14 Avenue", city: "Kochi", region: "Kerala", postalCode: "682036", country: "IN" },
    canEditGeneral: true, contact: { phone: "+91 484 555 0210", phoneMasked: "+91 484 •••• 210", email: null },
    invoiceDetails: { legalName: "Table Story Foods Pvt Ltd", taxNumber: "32AAKCT4417M1Z6", taxLabel: "GSTIN", billingEmail: null },
    businessTimeZone: { timeZone: "Asia/Kolkata", chosen: true }, ...over,
  }) as DashboardOrgPlanSummary;

const render = (o: DashboardOrgPlanSummary, rules = [IN, US]) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <GeneralForm org={o} rules={rules} currency="INR" businessName="Table Story" onSaved={() => undefined} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  h.prefs = undefined;
});

describe("GeneralForm", () => {
  it("says the legal name is shared by every business, the tax number is THIS business's, and keeps 'only' for the rest", () => {
    const html = render(org());
    expect(html.match(/Used on invoices for all your businesses/g)?.length).toBe(1);
    expect(html).toContain("Used on invoices for Table Story.");
    expect(html).toContain("Legal name applies to all your businesses; everything else to Table Story only.");
  });
  it("names the tax number and the postal code the country's own way, and has none for the USA", () => {
    expect(render(org())).toContain("GSTIN");
    expect(render(org())).toContain("PIN code");
    const us = render(org({ location: { country: "US" }, address: { line1: "1 Main", city: "Austin", region: "Texas", postalCode: "73301", country: "US" }, invoiceDetails: { legalName: null, taxNumber: null, taxLabel: null, billingEmail: null } }));
    expect(us).toContain("ZIP code");
    expect(us).not.toContain("GSTIN");
  });
  it("a reader below admin sees it read only, with the phone as the api masked it", () => {
    const html = render(org({ canEditGeneral: false, contact: { phone: "+91 484 •••• 210", phoneMasked: "+91 484 •••• 210", email: null } }));
    expect(html).toContain("Only an owner or an admin can change these details");
    expect(html).toContain("+91 484 •••• 210");
    expect(html).not.toContain("+91 484 555 0210");
  });
  it("shows the business's zone, not the person's own", () => {
    h.prefs = { timezone: "America/Los_Angeles" };
    const html = render(org({ businessTimeZone: { timeZone: "Asia/Kolkata", chosen: true } }));
    expect(html).toContain("Kolkata");
    expect(html).not.toContain("Los Angeles");
  });
  it("★no zone in force asks the business to pick one, never the browser's; one in force does not ask", () => {
    expect(render(org({ businessTimeZone: { timeZone: null, chosen: false } }))).toContain("Pick your business time zone");
    expect(render(org({ businessTimeZone: { timeZone: "Asia/Kolkata", chosen: true } }))).not.toContain("Pick your business time zone");
  });
  it("★a zone that could not be READ is an error with a retry, not 'pick one' and not 'worked out from your store'", () => {
    const html = render(org({ businessTimeZone: { error: true } }));
    expect(html).toContain('data-slot="zone-error"');
    expect(html).toContain("We could not read your business time zone.");
    expect(html).toContain("Try again");
    expect(html).not.toContain("Pick your business time zone");
    expect(html).not.toContain("Worked out from your store");
    expect(render(org())).not.toContain('data-slot="zone-error"');
  });
  it("★a registration that does not match the business's state says so beside the number (the api's own words)", () => {
    const notice = "Your GSTIN is for Maharashtra. Add the GSTIN for Karnataka.";
    const html = render(org({ invoiceDetails: { legalName: "Table Story Foods Pvt Ltd", taxNumber: null, taxLabel: "GSTIN", billingEmail: null, taxNotice: notice } }));
    expect(html).toContain('data-slot="tax-notice"');
    expect(html).toContain(notice);
    expect(render(org())).not.toContain('data-slot="tax-notice"');
  });
  it("★a country with no rule here (Germany) gets a free, enabled VAT number field", () => {
    const de = render(org({ location: { country: "DE" }, address: { line1: "1 Str", city: "Berlin", region: "Berlin", postalCode: "10115", country: "DE" }, invoiceDetails: { legalName: null, taxNumber: "DE123456789", taxLabel: null, billingEmail: null } }));
    expect(de).toContain("VAT number");
    expect(de).toContain("DE123456789");
    expect(de).not.toMatch(/id="[^"]*-taxNumber"[^>]*disabled/);
  });
});
