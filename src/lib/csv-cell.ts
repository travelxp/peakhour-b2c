/**
 * The one CSV cell for every file the Console builds itself (2026-12-31, security
 * audit: three downloads wrote post titles, campaign and product names as they
 * were).
 *
 * ★A spreadsheet reads a leading = + - @ (or its full-width form) as a formula,
 * also behind white space or an invisible character that an importer trims, and
 * these words come from merchants, shoppers and strangers. Such TEXT gets an
 * apostrophe. Text is always quoted.
 * ★Only the START of a cell is guarded: the file carries the words the screen
 * shows, and an apostrophe inside a text would change them.
 * ★Pass a number AS A NUMBER: it stays bare, and a negative one stays a number.
 */
// What an importer may trim or not show: white space, C0 controls, soft hyphen, zero-width and direction marks, BOM.
const STARTS_A_FORMULA = /^(?:[\t\r]|[\s\u0000-\u0008\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/;

export function neutraliseFormula(text: string): string {
  return STARTS_A_FORMULA.test(text) ? `'${text}` : text;
}

/**
 * One cell. An absent value is an empty cell, never 0. ★Never throws: what
 * arrives at run time is not always the declared type.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  return `"${neutraliseFormula(String(value)).replace(/"/g, '""')}"`;
}
