/** Settings > General: the Indian number format is the `en-IN` number locale on the user's preferences. */
export const INDIAN_NUMBER_FORMAT = "en-IN";

export function isIndianFormat(numberFormat: string | undefined | null): boolean {
  return numberFormat === INDIAN_NUMBER_FORMAT;
}
