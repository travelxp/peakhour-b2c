/**
 * The one CSV cell for every file the Console builds itself (2026-12-31, security
 * audit: three downloads wrote post titles, campaign and product names as they
 * were).
 *
 * ★A spreadsheet reads a leading = + - @ as a formula, also behind white space or
 * an invisible character that an importer trims, and these words come from
 * merchants, shoppers and strangers. Such TEXT gets an apostrophe.
 * ★Text is always quoted, AND the start of each piece after a ; tab or line break
 * is guarded too: a spreadsheet splitting on ; or tabs does not honour a quote
 * that is not at the start of its own cell.
 * ★Pass a number AS A NUMBER: it stays bare, and a negative one stays a number.
 */
const STARTS_A_FORMULA = /^(?:[\t\r]|[\s\u200B-\u200D\u2060\uFEFF]*[=+\-@])/;
/** A ; tab or line break with a formula character next, past anything an importer trims. */
const BREAK_BEFORE_A_FORMULA = /([;\t\r\n])(?=(?:(?![;\t\r\n])[\s\u200B-\u200D\u2060\uFEFF])*[=+\-@])/g;

export function neutraliseFormula(text: string): string {
  const inner = text.replace(BREAK_BEFORE_A_FORMULA, "$1'");
  return STARTS_A_FORMULA.test(text) ? `'${inner}` : inner;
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
