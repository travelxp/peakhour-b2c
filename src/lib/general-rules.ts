/**
 * Settings > General and Settings > Billing: the per-country rules (India, UK, USA, Canada) and the pure checks the forms run before they ask the api.
 *
 * The rules themselves are the api's (`GET /v1/dashboard/general-rules`): the labels, the state lists and the patterns come from there, so this page and the
 * api that saves cannot drift apart. The messages here say the same thing the api's say; the api still checks every save.
 */
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface GeneralRegion {
  code: string;
  name: string;
}

export interface GeneralTaxId {
  kind: "gstin" | "vat" | "gst_hst";
  field: "gstin" | "vatId" | "gstHstNumber";
  label: string;
  example: string;
  pattern: string;
  hint: string;
}

export interface GeneralCountryRule {
  code: string;
  name: string;
  postalLabel: string;
  postalExample: string;
  postalPattern: string;
  regionLabel: string;
  regions: GeneralRegion[];
  /** The UK: the region may be left out and, when given, is any text (a nation, a county or an area); the list is the usual choices. */
  regionOptional?: boolean;
  taxId: GeneralTaxId | null;
}

export const GENERAL_RULES_KEY = "/v1/dashboard/general-rules";

/** The four countries' rules. Static on the api, so it is read once per visit. */
export function useGeneralRules() {
  return useQuery({
    queryKey: [GENERAL_RULES_KEY],
    queryFn: async () => (await api.get<{ countries: GeneralCountryRule[] }>(GENERAL_RULES_KEY)).countries,
    staleTime: Infinity,
    retry: 1,
  });
}

/**
 * ★WHEN THE RULES CANNOT BE READ the four countries are still choosable, so the address and the tax number can still be entered: this static list holds only what is needed to draw the fields (the region is
 * free text, the postal code is any reasonable code). The api still checks every save with its own rules, and says so when something is wrong.
 */
const anyRegion = { regions: [] as GeneralRegion[], regionOptional: true };
export const FALLBACK_COUNTRY_RULES: readonly GeneralCountryRule[] = [
  { code: "IN", name: "India", postalLabel: "PIN code", postalExample: "682036", postalPattern: "^[0-9]{6}$", regionLabel: "State", ...anyRegion, taxId: { kind: "gstin", field: "gstin", label: "GSTIN", example: "32AAKCT4417M1Z6", pattern: "^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$", hint: "Your 15-character GST number." } },
  { code: "GB", name: "United Kingdom", postalLabel: "Postcode", postalExample: "SW1A 1AA", postalPattern: "^[A-Z0-9 ]{5,8}$", regionLabel: "Nation or county", ...anyRegion, taxId: { kind: "vat", field: "vatId", label: "VAT number", example: "GB123456789", pattern: "^GB(?:[0-9]{9}|[0-9]{12}|GD[0-9]{3}|HA[0-9]{3})$", hint: "Your UK VAT number." } },
  { code: "US", name: "United States", postalLabel: "ZIP code", postalExample: "94103", postalPattern: "^[0-9]{5}(?:-[0-9]{4})?$", regionLabel: "State", ...anyRegion, taxId: null },
  { code: "CA", name: "Canada", postalLabel: "Postal code", postalExample: "M5V 2T6", postalPattern: "^[A-Z0-9]{3} ?[A-Z0-9]{3}$", regionLabel: "Province", ...anyRegion, taxId: { kind: "gst_hst", field: "gstHstNumber", label: "GST/HST number", example: "123456789RT0001", pattern: "^[0-9]{9}RT[0-9]{4}$", hint: "Your 9-digit business number with RT and the 4-digit program account." } },
];

export function ruleFor(rules: readonly GeneralCountryRule[] | undefined, country: string | null | undefined): GeneralCountryRule | null {
  const code = (country ?? "").trim().toUpperCase();
  return rules?.find((r) => r.code === code) ?? null;
}

/** The region of a country by its stored name or code, case-insensitive. */
export function regionOf(rule: GeneralCountryRule | null, value: string | null | undefined): GeneralRegion | null {
  const v = (value ?? "").trim().toLowerCase();
  if (!rule || !v) return null;
  return rule.regions.find((r) => r.name.toLowerCase() === v || r.code.toLowerCase() === v) ?? null;
}

/** A tax number as written, reduced to what is stored (the api's rule): no spaces or dashes, upper case, a UK VAT number with its GB prefix. */
export function normalizeTaxNumber(country: string, raw: string): string {
  const cleaned = raw.replace(/[\s-]+/g, "").toUpperCase();
  if (!cleaned) return "";
  if (country.toUpperCase() === "GB" && /^(?:[0-9]{9}|[0-9]{12})$/.test(cleaned)) return `GB${cleaned}`;
  return cleaned;
}

export interface GeneralFormValues {
  name: string;
  /** What kind of business it is, in the person's words ("Spice shop"). The category is the api's own list and is changed on its own page. */
  businessType: string;
  legalName: string;
  taxNumber: string;
  phone: string;
  email: string;
  website: string;
  whatYouSell: string;
  street: string;
  street2: string;
  city: string;
  postalCode: string;
  region: string;
  country: string;
}

export type GeneralField = keyof GeneralFormValues;
export type GeneralErrors = Partial<Record<GeneralField, string>>;

/** The order the fields are drawn in, so the first error gets the focus. */
export const GENERAL_FIELD_ORDER: GeneralField[] = ["name", "businessType", "legalName", "taxNumber", "phone", "email", "website", "whatYouSell", "street", "street2", "city", "postalCode", "region", "country"];

const ADDRESS_FIELDS: GeneralField[] = ["street", "street2", "city", "postalCode", "region", "country"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** A website as the person typed it ("tablestory.in") made into the address the api stores ("https://tablestory.in"). Empty stays empty. */
export function websiteAddress(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

/** The list of what the business sells, as the one text box shows it. */
export function whatYouSellText(sectors: readonly string[] | null | undefined): string {
  return (sectors ?? []).join(", ");
}

/** The text box back into a list: commas, semicolons and new lines separate, each trimmed, empty and repeated ones dropped. */
export function parseWhatYouSell(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[,;\n]/)) {
    const t = part.trim().replace(/\s+/g, " ");
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out;
}

/** Phone: 7 to 15 digits, with an optional leading +, spaces, dots, dashes and brackets. Empty is fine. */
export function phoneProblem(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  if (!/^\+?[0-9 ().-]+$/.test(t)) return "That phone number does not look right. Use digits, with a + and the country code if you like.";
  const digits = t.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15 ? null : "That phone number does not look right. Use digits, with a + and the country code if you like.";
}

/** Everything the page can check without asking the api, in the api's words. Empty object = fine. */
export function checkGeneralForm(v: GeneralFormValues, rules: readonly GeneralCountryRule[] | undefined, saved?: GeneralFormValues, taxEdited = true): GeneralErrors {
  const e: GeneralErrors = {};
  if (!v.name.trim()) e.name = "Enter the business name.";
  // ★EACH FIELD IS CHECKED ONLY WHEN IT DIFFERS FROM WHAT IS SAVED (the way the tax number is): a legacy value nobody touched never blocks a save of something else
  const same = (k: GeneralField) => !!saved && v[k].trim() === saved[k].trim();
  const phone = same("phone") ? null : phoneProblem(v.phone);
  if (phone) e.phone = phone;
  if (!same("email") && v.email.trim() && !EMAIL.test(v.email.trim())) e.email = "That email does not look right.";
  const site = same("website") ? "" : v.website.trim();
  if (site) {
    try {
      const u = new URL(websiteAddress(site));
      if (!u.hostname.includes(".")) throw new Error("host");
    } catch {
      e.website = "That website address does not look right. It looks like tablestory.in.";
    }
  }
  const addressTouched = !saved || ADDRESS_FIELDS.some((k) => !same(k));
  const anyAddress = [v.street, v.street2, v.city, v.postalCode, v.region].some((x) => x.trim());
  const rule = ruleFor(rules, v.country);
  if (addressTouched && (anyAddress || v.country.trim())) {
    if (!v.street.trim()) e.street = "Enter the street.";
    if (!v.city.trim()) e.city = "Enter the city.";
    if (!v.country.trim()) e.country = "Choose a country.";
  }
  if (addressTouched && rule && (anyAddress || v.country.trim())) {
    if (!v.region.trim()) {
      if (!rule.regionOptional) e.region = `Choose a ${rule.regionLabel.toLowerCase()}.`;
    } else if (!rule.regionOptional && !regionOf(rule, v.region)) e.region = `That is not a ${rule.regionLabel.toLowerCase()} of ${rule.name}. Choose a region from the list.`;
    // an Indian PIN is six digits: "682 036" is read as 682036 (the api stores it without the space)
    const postal = (rule.code === "IN" ? v.postalCode.replace(/\s+/g, "") : v.postalCode.trim()).toUpperCase();
    if (!postal) e.postalCode = `Enter the ${rule.postalLabel}.`;
    else if (!new RegExp(rule.postalPattern).test(postal)) e.postalCode = `That ${rule.postalLabel} does not look right. It looks like ${rule.postalExample}.`;
  }
  const number = normalizeTaxNumber(v.country, v.taxNumber);
  // ★ONLY WHAT CHANGED, AND ONLY WITH A RULE TO CHECK IT BY: a value that was saved and was not touched never blocks a save (it may sit in a disabled field), the rules may not have loaded, and a
  //  country with no rule here is the api's to check. Clearing the field is never an error.
  // ★A FIELD THAT IS NOT DRAWN NEVER BLOCKS A SAVE: a country with no tax number here (the US) draws no field, so a legacy number on file is not this form's to refuse when only the state moves.
  //  A moved country or state re-checks the number only where the country HAS a tax number (the GSTIN must agree with the state).
  const numberChanged = !saved || normalizeTaxNumber(saved.country, saved.taxNumber) !== number;
  const moved = !saved || saved.country !== v.country || saved.region !== v.region;
  // ★A NUMBER THAT WAS ONLY SHOWN (the saved one, or the saved one of the kind a country change switched to) is not sent, so it is not checked: only what the person typed is the form's to refuse
  if (taxEdited && number && (numberChanged || (moved && !!rule?.taxId)) && rules && rules.length > 0) {
    if (!v.country.trim()) e.taxNumber = "Choose the country first, so the number can be checked.";
    else if (!rule) {
      // no rule for this country: nothing to check it by here; the api decides
    } else if (!rule.taxId) e.taxNumber = `${rule.name} has no tax number to enter here. Leave it empty.`;
    else if (!new RegExp(rule.taxId.pattern).test(number)) e.taxNumber = `That ${rule.taxId.label} does not look right. It looks like ${rule.taxId.example}.`;
    else if (rule.code === "IN") {
      const state = regionOf(rule, v.region);
      if (state && number.slice(0, 2) !== state.code) {
        const other = rule.regions.find((r) => r.code === number.slice(0, 2))?.name;
        e.taxNumber = `The GSTIN starts with ${number.slice(0, 2)}${other ? ` (${other})` : ""}, but the state is ${state.name} (${state.code}). They must match.`;
      }
    }
  }
  return e;
}

/** The first field with an error, in drawn order. */
export function firstError(e: GeneralErrors): GeneralField | null {
  return GENERAL_FIELD_ORDER.find((k) => e[k]) ?? null;
}

// ── the save ─────────────────────────────────────────────────────────────────────────────────────────────

/** What `GET /v1/dashboard/org` gives the form (the fields it reads). */
export interface GeneralSource {
  name?: string | null;
  businessType?: string | null;
  websiteUrl?: string | null;
  taxonomy?: { sectors?: string[] } | null;
  location?: { country?: string } | null;
  address?: { line1: string; line2?: string; city: string; region?: string; postalCode?: string; country: string } | null;
  canEditGeneral?: boolean;
  contact?: { phone: string | null; phoneMasked: string | null; email: string | null };
  invoiceDetails?: { legalName: string | null; taxNumber: string | null; taxNumbers?: Record<string, string>; taxLabel: string | null; billingEmail: string | null; taxNotice?: string | null };
}

/** The values the form opens with. The website is shown without its https:// (the way the design draws it); an http:// address keeps its scheme in the box, so editing it never turns it into https. */
export function initialGeneralValues(o: GeneralSource): GeneralFormValues {
  return {
    name: o.name ?? "",
    businessType: o.businessType ?? "",
    legalName: o.invoiceDetails?.legalName ?? "",
    taxNumber: o.invoiceDetails?.taxNumber ?? "",
    phone: o.contact?.phone ?? "",
    email: o.contact?.email ?? "",
    website: (o.websiteUrl ?? "").replace(/^https:\/\//i, "").replace(/\/$/, ""),
    whatYouSell: whatYouSellText(o.taxonomy?.sectors),
    street: o.address?.line1 ?? "",
    street2: o.address?.line2 ?? "",
    city: o.address?.city ?? "",
    postalCode: o.address?.postalCode ?? "",
    region: o.address?.region ?? "",
    // empty when no address is saved: the country is the person's to choose, never filled from the business's location
    country: (o.address?.country ?? "").toUpperCase(),
  };
}


/**
 * What to send for an edited form: ONLY what changed, so an untouched field is never rewritten (a name sent again would mark the profile as the person's own and stop the
 * catalogue re-read from refreshing it). `{}` means nothing to save. "What you sell" is compared as the text the box showed, so a sector that contains a comma is never split by
 * a save that did not touch the box.
 */
export function buildGeneralUpdate(v: GeneralFormValues, init: GeneralFormValues, taxEdited = true): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  const t = (s: string) => s.trim();
  if (t(v.name) !== t(init.name)) body.name = t(v.name);
  if (t(v.businessType) !== t(init.businessType)) body.businessType = t(v.businessType);
  if (t(v.legalName) !== t(init.legalName)) body.legalName = t(v.legalName);
  const numberNow = normalizeTaxNumber(v.country, v.taxNumber);
  const numberThen = normalizeTaxNumber(init.country, init.taxNumber);
  // ★ONLY WHAT THE PERSON TYPED: a number that was merely shown (the saved one, or the saved one of the kind a country change switched to) is never sent
  if (taxEdited && numberNow !== numberThen) body.taxNumber = numberNow;
  const contact: Record<string, string> = {};
  if (t(v.phone) !== t(init.phone)) contact.phone = t(v.phone);
  // trimmed and compared exactly: the api stores the address lower-cased, and a person who only changed its case is making a change
  if (t(v.email) !== t(init.email)) contact.email = t(v.email);
  if (Object.keys(contact).length > 0) body.contact = contact;
  if (t(v.website) !== t(init.website)) body.websiteUrl = websiteAddress(v.website);
  if (t(v.whatYouSell) !== t(init.whatYouSell)) body.taxonomy = { sectors: parseWhatYouSell(v.whatYouSell) };
  if (ADDRESS_FIELDS.some((k) => t(v[k]) !== t(init[k]))) {
    const blank = ADDRESS_FIELDS.every((k) => !t(v[k]));
    if (blank) body.address = null;
    else {
      body.address = {
        line1: t(v.street),
        ...(t(v.street2) ? { line2: t(v.street2) } : {}),
        city: t(v.city),
        ...(t(v.region) ? { region: t(v.region) } : {}),
        ...(t(v.postalCode) ? { postalCode: t(v.postalCode) } : {}),
        country: t(v.country).toUpperCase(),
      };
    }
    if (t(v.country).toUpperCase() !== t(init.country).toUpperCase() && t(v.country)) body.countryCode = t(v.country).toUpperCase();
  }
  return body;
}

/** Has the person changed anything the form holds, against what it opened with? (Tax numbers compare as the api stores them.) */
export function hasChanges(v: GeneralFormValues, base: GeneralFormValues): boolean {
  return (Object.keys(v) as GeneralField[]).some((k) => (k === "taxNumber" ? normalizeTaxNumber(v.country, v.taxNumber) !== normalizeTaxNumber(base.country, base.taxNumber) : v[k].trim() !== base[k].trim()));
}
