/** Settings > General: the Indian number format is the `en-IN` number locale on the user's preferences. */
export const INDIAN_NUMBER_FORMAT = "en-IN";

export function isIndianFormat(numberFormat: string | undefined | null): boolean {
  return numberFormat === INDIAN_NUMBER_FORMAT;
}

/** Turning the switch OFF saves this explicit Western value: removing the field would fall back to the business country's locale (en-IN for an Indian store) and the switch could never read off. */
export const WESTERN_NUMBER_FORMAT = "en-US";

/** The effective number locale: the person's saved one, else the business country's, else en-US; the switch shows THIS, country default included. */
export function effectiveNumberFormat(saved: string | undefined | null, countryLocale: string | undefined): string {
  return saved || countryLocale || WESTERN_NUMBER_FORMAT;
}
