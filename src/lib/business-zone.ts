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

/** Countries that span several zones: a default would be wrong for most of the country, so the browser's zone wins over it while the business has none. */
const MULTI_ZONE = new Set(["US", "CA", "AU", "BR", "MX", "RU", "ID", "KZ", "CN", "AR", "CL"]);

/** A sensible zone for a country we sell in, or null where we hold none (the browser's zone is then the answer). */
export function countryDefaultZone(country: string | null | undefined): string | null {
  return COUNTRY_ZONE[(country ?? "").trim().toUpperCase()] ?? null;
}

/** Is this a zone name the engine can read? */
export function isReadableZone(zone: unknown): zone is string {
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
  if (isReadableZone(businessZone)) return businessZone.trim();
  const byCountry = countryDefaultZone(country);
  if (byCountry && MULTI_ZONE.has((country ?? "").trim().toUpperCase()) && isReadableZone(browserZone)) return browserZone.trim();
  if (byCountry) return byCountry;
  return isReadableZone(browserZone) ? browserZone.trim() : null;
}
