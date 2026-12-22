/**
 * THE ONE TIME ZONE FOR "WHEN" IS THE BUSINESS'S (Settings > General sets it). There is no personal time-zone setting, and the BROWSER'S zone is never a business's: a screen that needs a zone takes, in this order,
 * the business's own (its setting, else its store's, which the api has already resolved), then a default for the business's country, then none (the business is asked to pick one).
 */
const COUNTRY_ZONE: Readonly<Record<string, string>> = {
  IN: "Asia/Kolkata",
  GB: "Europe/London",
  US: "America/New_York",
  CA: "America/Toronto",
};

/** A sensible zone for a country we sell in, or null where we hold none (the business is then asked to pick one). */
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

/** The business's own zone (chosen, else its store's), else the country's default, else null. Never the browser's, never the signed-in person's own setting. */
export function resolveBusinessZone(businessZone: string | null | undefined, country: string | null | undefined): string | null {
  if (isReadableZone(businessZone)) return businessZone.trim();
  return countryDefaultZone(country);
}
