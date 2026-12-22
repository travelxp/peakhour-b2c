import { describe, it, expect } from "vitest";
import {
  FALLBACK_COUNTRY_RULES,
  buildGeneralUpdate,
  hasChanges,
  checkGeneralForm,
  firstError,
  initialGeneralValues,
  parseWhatYouSell,
  phoneProblem,
  websiteAddress,
  whatYouSellText,
  type GeneralCountryRule,
  type GeneralFormValues,
} from "./general-rules";

const IN: GeneralCountryRule = {
  code: "IN", name: "India", postalLabel: "PIN code", postalExample: "682036", postalPattern: "^[1-9][0-9]{5}$", regionLabel: "State",
  regions: [{ code: "32", name: "Kerala" }, { code: "29", name: "Karnataka" }],
  taxId: { kind: "gstin", field: "gstin", label: "GSTIN", example: "32AAKCT4417M1Z6", pattern: "^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$", hint: "" },
};
const GB: GeneralCountryRule = {
  code: "GB", name: "United Kingdom", postalLabel: "Postcode", postalExample: "SW1A 1AA", postalPattern: "^[A-Z]{1,2}[0-9][A-Z0-9]? ?[0-9][A-Z]{2}$", regionLabel: "Nation",
  regions: [{ code: "ENG", name: "England" }],
  taxId: { kind: "vat", field: "vatId", label: "VAT number", example: "GB123456789", pattern: "^GB(?:[0-9]{9}|[0-9]{12})$", hint: "" },
};
const US: GeneralCountryRule = { code: "US", name: "United States", postalLabel: "ZIP code", postalExample: "94103", postalPattern: "^[0-9]{5}(?:-[0-9]{4})?$", regionLabel: "State", regions: [{ code: "TX", name: "Texas" }, { code: "OH", name: "Ohio" }], taxId: null };
const RULES = [IN, GB, US];

const base: GeneralFormValues = {
  name: "Table Story · Kochi", businessType: "Spice shop", legalName: "Table Story Foods Pvt Ltd", taxNumber: "32AAKCT4417M1Z6", phone: "+91 484 5550 210", email: "hello@tablestory.in", website: "tablestory.in",
  whatYouSell: "Kerala spices, spice gift boxes", street: "14/220 Panampilly Avenue", street2: "", city: "Kochi", postalCode: "682036", region: "Kerala", country: "IN",
};

describe("buildGeneralUpdate and the tax number", () => {
  it("a number that was only SHOWN is never sent: a country change that swaps in another kind's saved number writes no taxNumber", () => {
    const gb = { ...base, country: "GB", region: "England", taxNumber: "GB123456789", postalCode: "LS1 1BA" };
    expect(buildGeneralUpdate(gb, base, false)).not.toHaveProperty("taxNumber");
    expect(buildGeneralUpdate(gb, base, true)).toHaveProperty("taxNumber", "GB123456789");
    expect(buildGeneralUpdate({ ...base, taxNumber: "" }, base, true)).toHaveProperty("taxNumber", "");
  });
  it("the UK region is optional and free text: Greater London needs no list entry, other countries still hold their list", () => {
    const UKR = { ...GB, regionOptional: true };
    const uk = { ...base, country: "GB", region: "Greater London", taxNumber: "", postalCode: "LS1 1BA" };
    expect(checkGeneralForm(uk, [IN, UKR, US]).region).toBeUndefined();
    expect(checkGeneralForm({ ...uk, region: "" }, [IN, UKR, US]).region).toBeUndefined();
    expect(checkGeneralForm({ ...uk, region: "Greater London" }, [IN, GB, US]).region).toMatch(/not a nation/);
  });
});

describe("a number that was only shown is not checked, and an http website keeps its scheme", () => {
  it("checkGeneralForm skips the number when the person did not type it (a shown saved number of another kind never blocks); a typed one is checked", () => {
    const shown = { ...base, country: "GB", region: "England", postalCode: "LS1 1BA", taxNumber: "32AAKCT4417M1Z6" };
    expect(checkGeneralForm(shown, RULES, base, false).taxNumber).toBeUndefined();
    expect(checkGeneralForm(shown, RULES, base, true).taxNumber).toBeDefined();
  });
  it("an http:// website opens with its scheme in the box and an edit of it is sent as http://, never https://", () => {
    const init = initialGeneralValues({ websiteUrl: "http://old-shop.example.com" } as never);
    expect(init.website).toBe("http://old-shop.example.com");
    expect(buildGeneralUpdate({ ...init, website: "http://new-shop.example.com" }, init).websiteUrl).toBe("http://new-shop.example.com");
    expect(buildGeneralUpdate(init, init).websiteUrl).toBeUndefined();
    // an https address is still shown without its scheme, and a bare host still gets https
    const secure = initialGeneralValues({ websiteUrl: "https://shop.example.com/" } as never);
    expect(secure.website).toBe("shop.example.com");
    expect(buildGeneralUpdate({ ...secure, website: "other.example.com" }, secure).websiteUrl).toBe("https://other.example.com");
  });
});

describe("checkGeneralForm", () => {
  it("a name-only save is not blocked by a country that is set while no address is saved", () => {
    const saved = initialGeneralValues({ name: "Table Story", location: { country: "IN" }, address: null });
    expect(saved.country).toBe("");
    expect(checkGeneralForm({ ...saved, name: "Table Story Kochi" }, RULES, saved)).toEqual({});
  });
  it("an untouched legacy bad PIN, phone, email or website never blocks a save of something else", () => {
    const saved = { ...base, postalCode: "6820", phone: "call me", email: "hello", website: "not a site" };
    expect(checkGeneralForm({ ...saved, legalName: "New Name" }, RULES, saved)).toEqual({});
    // touching the PIN checks it again
    expect(checkGeneralForm({ ...saved, postalCode: "6821" }, RULES, saved).postalCode).toMatch(/PIN code/);
    expect(checkGeneralForm({ ...saved, phone: "nope" }, RULES, saved).phone).toBeTruthy();
  });
  it("a whole India form is fine", () => {
    expect(checkGeneralForm(base, RULES)).toEqual({});
  });
  it("names the PIN code and the state for India, the postcode and the nation for the UK, the ZIP code for the USA", () => {
    expect(checkGeneralForm({ ...base, postalCode: "6820" }, RULES).postalCode).toMatch(/^That PIN code does not look right/);
    expect(checkGeneralForm({ ...base, country: "GB", region: "England", taxNumber: "", postalCode: "12345" }, RULES).postalCode).toMatch(/^That Postcode does not look right/);
    expect(checkGeneralForm({ ...base, country: "US", region: "Texas", taxNumber: "", postalCode: "7330" }, RULES).postalCode).toMatch(/^That ZIP code does not look right/);
    expect(checkGeneralForm({ ...base, country: "GB", region: "", taxNumber: "" }, RULES).region).toBe("Choose a nation.");
  });
  it("a state that is not on the country's list is refused", () => {
    expect(checkGeneralForm({ ...base, region: "Texas" }, RULES).region).toMatch(/not a state of India/);
  });
  it("a GSTIN must be 15 characters and agree with the state", () => {
    expect(checkGeneralForm({ ...base, taxNumber: "32AAKCT4417M1Z" }, RULES).taxNumber).toMatch(/^That GSTIN does not look right/);
    expect(checkGeneralForm({ ...base, region: "Karnataka" }, RULES).taxNumber).toMatch(/starts with 32 \(Kerala\), but the state is Karnataka \(29\)/);
    expect(checkGeneralForm({ ...base, taxNumber: "32aakct4417m1z6" }, RULES).taxNumber).toBeUndefined();
  });
  it("a UK VAT number may be typed without its GB; the USA has none to enter", () => {
    const uk = { ...base, country: "GB", region: "England", postalCode: "LS1 1BA" };
    expect(checkGeneralForm({ ...uk, taxNumber: "123 456 789" }, RULES).taxNumber).toBeUndefined();
    expect(checkGeneralForm({ ...uk, taxNumber: "12345" }, RULES).taxNumber).toMatch(/VAT number/);
    expect(checkGeneralForm({ ...base, country: "US", region: "Texas", postalCode: "73301" }, RULES).taxNumber).toMatch(/no tax number/);
  });
  it("the phone, the email and the website are checked; the business name is required", () => {
    const e = checkGeneralForm({ ...base, name: " ", phone: "call me", email: "hello", website: "not a site" }, RULES);
    expect(Object.keys(e).sort()).toEqual(["email", "name", "phone", "website"]);
    expect(checkGeneralForm({ ...base, website: "https://tablestory.in" }, RULES).website).toBeUndefined();
  });
  it("an address needs a street, a city and a country together; none at all is fine", () => {
    const empty = { ...base, street: "", street2: "", city: "", postalCode: "", region: "", country: "", taxNumber: "" };
    expect(checkGeneralForm(empty, RULES)).toEqual({});
    expect(Object.keys(checkGeneralForm({ ...empty, city: "Kochi" }, RULES)).sort()).toEqual(["country", "street"]);
  });
  it("the first error in drawn order gets the focus", () => {
    expect(firstError(checkGeneralForm({ ...base, email: "x", postalCode: "1" }, RULES))).toBe("email");
    expect(firstError({})).toBeNull();
  });
});

describe("what you sell", () => {
  it("is the one list of sectors, as a box and back", () => {
    expect(whatYouSellText(["Kerala spices", "festive hampers"])).toBe("Kerala spices, festive hampers");
    expect(parseWhatYouSell("Kerala spices,  spice gift boxes;\nfestive hampers, kerala spices, ")).toEqual(["Kerala spices", "spice gift boxes", "festive hampers"]);
    expect(parseWhatYouSell("")).toEqual([]);
  });
});

describe("small pieces", () => {
  it("a website gets its https:// only when it has none", () => {
    expect(websiteAddress("tablestory.in")).toBe("https://tablestory.in");
    expect(websiteAddress("http://tablestory.in")).toBe("http://tablestory.in");
    expect(websiteAddress("  ")).toBe("");
  });
  it("a phone is 7 to 15 digits", () => {
    expect(phoneProblem("")).toBeNull();
    expect(phoneProblem("+91 484 5550 210")).toBeNull();
    expect(phoneProblem("123")).not.toBeNull();
    expect(phoneProblem("12345678901234567")).not.toBeNull();
  });
});

describe("buildGeneralUpdate: only what changed", () => {
  const saved = initialGeneralValues({
    name: "Table Story · Kochi", businessType: "Spice shop", websiteUrl: "https://tablestory.in", taxonomy: { sectors: ["Kerala spices", "spice gift boxes"] }, location: { country: "IN" },
    address: { line1: "14/220 Panampilly Avenue", city: "Kochi", region: "Kerala", postalCode: "682036", country: "IN" }, canEditGeneral: true,
    contact: { phone: "+91 484 5550 210", phoneMasked: "+91 484 •••• 210", email: "hello@tablestory.in" },
    invoiceDetails: { legalName: "Table Story Foods Pvt Ltd", taxNumber: "32AAKCT4417M1Z6", taxLabel: "GSTIN", billingEmail: null },
  });
  it("the form opens on the saved values, the website without its https://", () => {
    expect(saved).toEqual(base);
  });
  it("nothing changed sends nothing (a name sent again would mark the profile as the person's own)", () => {
    expect(buildGeneralUpdate(saved, saved)).toEqual({});
    expect(buildGeneralUpdate({ ...saved, name: " Table Story · Kochi " }, saved)).toEqual({});
  });
  it("each changed group is sent by itself", () => {
    expect(buildGeneralUpdate({ ...saved, name: "New name" }, saved)).toEqual({ name: "New name" });
    expect(buildGeneralUpdate({ ...saved, legalName: "X Ltd" }, saved)).toEqual({ legalName: "X Ltd" });
    expect(buildGeneralUpdate({ ...saved, phone: "" }, saved)).toEqual({ contact: { phone: "" } });
    expect(buildGeneralUpdate({ ...saved, email: "a@b.in", phone: "+91 484 5550 211" }, saved)).toEqual({ contact: { phone: "+91 484 5550 211", email: "a@b.in" } });
    expect(buildGeneralUpdate({ ...saved, website: "shop.in" }, saved)).toEqual({ websiteUrl: "https://shop.in" });
    expect(buildGeneralUpdate({ ...saved, website: "" }, saved)).toEqual({ websiteUrl: "" });
    expect(buildGeneralUpdate({ ...saved, whatYouSell: "tea" }, saved)).toEqual({ taxonomy: { sectors: ["tea"] } });
  });
  it("a tax number typed in another case or with spaces is not a change", () => {
    expect(buildGeneralUpdate({ ...saved, taxNumber: "32aakct 4417 m1z6" }, saved)).toEqual({});
    expect(buildGeneralUpdate({ ...saved, taxNumber: "" }, saved)).toEqual({ taxNumber: "" });
  });
  it("an address change sends the whole address, and a new country sends the country too", () => {
    expect(buildGeneralUpdate({ ...saved, city: "Kozhikode" }, saved)).toEqual({ address: { line1: "14/220 Panampilly Avenue", city: "Kozhikode", region: "Kerala", postalCode: "682036", country: "IN" } });
    const moved = buildGeneralUpdate({ ...saved, country: "GB", region: "England", postalCode: "LS1 1BA", taxNumber: "" }, saved);
    expect(moved).toMatchObject({ countryCode: "GB", taxNumber: "", address: { country: "GB", region: "England", postalCode: "LS1 1BA" } });
  });
  it("emptying every address box removes the address", () => {
    expect(buildGeneralUpdate({ ...saved, street: "", street2: "", city: "", postalCode: "", region: "", country: "", taxNumber: "" }, saved)).toMatchObject({ address: null });
  });
  it("a sector that holds a comma is never split by a save that did not touch the box", () => {
    const withComma = initialGeneralValues({ taxonomy: { sectors: ["Tea, coffee and spices"] } });
    expect(buildGeneralUpdate({ ...withComma, name: "N" }, withComma)).toEqual({ name: "N" });
  });
});

describe("the tax number is checked only when it changed, and only with a rule loaded", () => {
  const bad = { ...base, taxNumber: "not a number" };
  it("an untouched saved value never blocks a save, whatever it looks like", () => {
    expect(checkGeneralForm(bad, RULES, bad).taxNumber).toBeUndefined();
    expect(checkGeneralForm(bad, RULES, base).taxNumber).toMatch(/GSTIN/);
  });
  it("with the rules not loaded, or a country with none, it is the api's to check", () => {
    expect(checkGeneralForm(bad, undefined, base).taxNumber).toBeUndefined();
    expect(checkGeneralForm(bad, [], base).taxNumber).toBeUndefined();
    expect(checkGeneralForm({ ...base, country: "FR", region: "", street: "", city: "", postalCode: "", taxNumber: "FR123" }, RULES, base).taxNumber).toBeUndefined();
  });
  it("a field with no tax number can be cleared", () => {
    expect(checkGeneralForm({ ...base, taxNumber: "" }, RULES, bad).taxNumber).toBeUndefined();
  });
  it("a changed state beside an unchanged GSTIN is still caught", () => {
    expect(checkGeneralForm({ ...base, region: "Karnataka" }, RULES, base).taxNumber).toMatch(/must match|They must match/);
  });
});

describe("an Indian PIN typed with a space", () => {
  it("is read as the six digits", () => {
    expect(checkGeneralForm({ ...base, postalCode: "682 036" }, RULES).postalCode).toBeUndefined();
  });
});

describe("hasChanges", () => {
  it("is false for the same values (a tax number in another case is the same) and true for any edit", () => {
    expect(hasChanges(base, base)).toBe(false);
    expect(hasChanges({ ...base, taxNumber: "32aakct 4417 m1z6" }, base)).toBe(false);
    expect(hasChanges({ ...base, city: "Kozhikode" }, base)).toBe(true);
  });
});

describe("round 3: only what is drawn can block a save", () => {
  const usSaved: GeneralFormValues = { ...base, country: "US", region: "Texas", postalCode: "73301", taxNumber: "32AAKCT4417M1Z6", street: "1 Main St", city: "Austin" };
  it("a US region change with a legacy tax number on file saves: no tax field is drawn for the US", () => {
    expect(checkGeneralForm({ ...usSaved, region: "Ohio" }, RULES, usSaved)).toEqual({});
    expect(checkGeneralForm(usSaved, RULES, usSaved)).toEqual({});
  });
  it("a number typed for a country with no tax number is still refused, because the person changed it", () => {
    expect(checkGeneralForm({ ...usSaved, taxNumber: "123" }, RULES, usSaved).taxNumber).toMatch(/no tax number/);
  });
  it("an India GSTIN is re-checked against the state when the state moves", () => {
    const saved = { ...base };
    expect(checkGeneralForm({ ...base, region: "Karnataka" }, RULES, saved).taxNumber).toMatch(/must match/);
  });
});

describe("round 3: what an India save sends", () => {
  it("a GSTIN saved with the address sends the region beside it, and an India form with no region is refused before anything is sent", () => {
    const edited = { ...base, taxNumber: "29AAKCT4417M1Z8", region: "Karnataka", postalCode: "560001", city: "Bengaluru" };
    const body = buildGeneralUpdate(edited, base) as { taxNumber?: string; address?: { region?: string; country: string } };
    expect(body.taxNumber).toBe("29AAKCT4417M1Z8");
    expect(body.address).toMatchObject({ region: "Karnataka", country: "IN" });
    expect(checkGeneralForm({ ...edited, region: "" }, RULES, base).region).toMatch(/^Choose a state/);
  });
  it("the type is sent only when it changed", () => {
    expect(buildGeneralUpdate(base, base)).toEqual({});
    expect(buildGeneralUpdate({ ...base, businessType: "Tea merchant" }, base)).toEqual({ businessType: "Tea merchant" });
  });
  it("emails compare trimmed and exactly: a change of case is a change, spaces are not", () => {
    expect(buildGeneralUpdate({ ...base, email: "  hello@tablestory.in " }, base)).toEqual({});
    expect(buildGeneralUpdate({ ...base, email: "Hello@tablestory.in" }, base)).toEqual({ contact: { email: "Hello@tablestory.in" } });
  });
});

describe("the static country list used when the rules cannot be read", () => {
  it("★names India, the UK, the USA and Canada, so the address and the tax number can still be entered", () => {
    expect(FALLBACK_COUNTRY_RULES.map((r) => r.code)).toEqual(["IN", "GB", "US", "CA"]);
    const v = { ...initialGeneralValues({ name: "Table Story", address: { line1: "14 Avenue", city: "Kochi", region: "Kerala", postalCode: "682036", country: "IN" }, invoiceDetails: { legalName: null, taxNumber: null, taxLabel: null, billingEmail: null } }), taxNumber: "32AAKCT4417M1Z6" };
    // a free-text region is accepted (there is no list to pick from), and a well-formed GSTIN passes
    expect(checkGeneralForm({ ...v, region: "Kerala" }, FALLBACK_COUNTRY_RULES)).toEqual({});
    // a GSTIN that is not a GSTIN is still refused before the api is asked
    expect(checkGeneralForm({ ...v, taxNumber: "not a gstin" }, FALLBACK_COUNTRY_RULES).taxNumber).toMatch(/GSTIN/);
    // the USA has no tax number
    expect(FALLBACK_COUNTRY_RULES.find((r) => r.code === "US")?.taxId).toBeNull();
  });
  it("★Settings > General hands the static list to the form when the rules failed (source)", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(resolve(process.cwd(), "src/app/(site)/dashboard/settings/page.tsx"), "utf8");
    expect(src).toMatch(/rules=\{rulesQ\.data \?\? \(rulesFailed \? FALLBACK_COUNTRY_RULES : \[\]\)\}/);
    const bill = readFileSync(resolve(process.cwd(), "src/app/(site)/dashboard/settings/billing/page.tsx"), "utf8");
    expect(bill).toMatch(/rulesQ\.isError \? FALLBACK_COUNTRY_RULES/);
  });
});
