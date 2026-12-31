/**
 * The one CSV cell for every file the Console builds itself (2026-12-31, security
 * audit: three downloads wrote post titles, campaign and product names as they
 * were).
 *
 * ★A spreadsheet reads a leading = + - @ (or a tab or return) as a formula, and
 * these words come from merchants, shoppers and strangers. Such TEXT gets an
 * apostrophe. ★Pass a number AS A NUMBER: a negative one must stay a number.
 */
export function neutraliseFormula(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/** One cell, quoted only where CSV needs it. An absent value is an empty cell, never 0. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const s = typeof value === "string" ? neutraliseFormula(value) : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
