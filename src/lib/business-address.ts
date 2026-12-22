/**
 * The business's postal address on Settings > General (lane a11). The api stores it on the business (`address` on GET and PUT /v1/dashboard/org); `null` means none saved.
 * line1, city and country go together: either all three are given, or the whole address is empty (which removes it).
 */
export interface BusinessAddress {
  line1: string;
  line2?: string;
  city: string;
  region?: string;
  postalCode?: string;
  country: string;
}

export interface AddressForm {
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
}

export const EMPTY_ADDRESS_FORM: AddressForm = { line1: "", line2: "", city: "", region: "", postalCode: "", country: "" };

export function addressToForm(a: BusinessAddress | null | undefined, fallbackCountry = ""): AddressForm {
  return a
    ? { line1: a.line1, line2: a.line2 ?? "", city: a.city, region: a.region ?? "", postalCode: a.postalCode ?? "", country: a.country }
    : { ...EMPTY_ADDRESS_FORM, country: fallbackCountry.toUpperCase() };
}

/** One line for display: "12 High St, Flat 2, Leeds, West Yorkshire, LS1 1AA, GB". */
export function addressLine(a: BusinessAddress | null | undefined): string | null {
  if (!a) return null;
  return [a.line1, a.line2, a.city, a.region, a.postalCode, a.country].filter((p) => p && p.trim() !== "").join(", ");
}

/**
 * What to send for an edited form: `undefined` = unchanged, `null` = remove, an object = save.
 * An address with only some of line1, city and country filled is refused with a sentence, never sent.
 */
export function addressUpdate(form: AddressForm, saved: BusinessAddress | null | undefined): { ok: true; value: BusinessAddress | null | undefined } | { ok: false; message: string } {
  const t = (s: string) => s.trim();
  const core = [t(form.line1), t(form.city), t(form.country)];
  const optional = [t(form.line2), t(form.region), t(form.postalCode)];
  const none = [...core, ...optional].every((v) => v === "");
  if (none) return { ok: true, value: saved ? null : undefined };
  if (core.some((v) => v === "")) return { ok: false, message: "An address needs a street line, a city and a country, or leave every box empty to remove it." };
  if (!/^[A-Za-z]{2}$/.test(t(form.country))) return { ok: false, message: "Country is the two-letter code, like IN or GB." };
  const next: BusinessAddress = {
    line1: t(form.line1),
    ...(t(form.line2) ? { line2: t(form.line2) } : {}),
    city: t(form.city),
    ...(t(form.region) ? { region: t(form.region) } : {}),
    ...(t(form.postalCode) ? { postalCode: t(form.postalCode) } : {}),
    country: t(form.country).toUpperCase(),
  };
  const same = !!saved && (["line1", "line2", "city", "region", "postalCode", "country"] as const).every((k) => (next[k] ?? "") === (saved[k] ?? ""));
  return { ok: true, value: same ? undefined : next };
}
