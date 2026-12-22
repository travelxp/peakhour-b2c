/**
 * THE ONE TIME ZONE FOR "WHEN" IS THE BUSINESS'S (Settings > General sets it). There is no personal time-zone setting: a screen that needs a zone takes, in this order,
 * the business's zone, then a default for the business's country, then the browser's.
 */
const COUNTRY_ZONE: Readonly<Record<string, string>> = {
  IN: "Asia/Kolkata",
  GB: "Europe/London",
  US: "America/New_York",
  CA: "America/Toronto",
};

/** A sensible zone for a country we sell in, or null where we hold none (the browser's zone is then the answer). */
export function countryDefaultZone(country: string | null | undefined): string | null {
  return COUNTRY_ZONE[(country ?? "").trim().toUpperCase()] ?? null;
}

function readable(zone: unknown): zone is string {
  if (typeof zone !== "string" || !zone.trim()) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone.trim() });
    return true;
  } catch {
    return false;
  }
}

/** Business zone, else the country's default, else the browser's, else null (never the signed-in person's own setting). */
export function resolveBusinessZone(businessZone: string | null | undefined, country: string | null | undefined, browserZone: string | null | undefined): string | null {
  if (readable(businessZone)) return businessZone.trim();
  const byCountry = countryDefaultZone(country);
  if (byCountry) return byCountry;
  return readable(browserZone) ? browserZone.trim() : null;
}
