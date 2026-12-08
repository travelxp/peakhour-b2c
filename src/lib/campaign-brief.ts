/**
 * Reading the typed brief: what Peakhour understood (product, who for, where, by when), so the matching detail chip turns on.
 * Plain pattern reading, no model: "Sell <product> to <who> in <where> before <when>". Anything it cannot read is left empty and the
 * plan suggests it (nothing is required).
 */

export interface BriefTokens {
  product?: string;
  who?: string;
  where?: string;
  when?: string;
}

export type BriefTokenKey = keyof BriefTokens;

export const TOKEN_LABEL: Record<BriefTokenKey, string> = { product: "Product", who: "Who for", where: "Where", when: "By when" };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** `YYYY-MM-DD` for "20 Dec" / "Dec 20" / "20 December 2026", the next such day on or after `today`. Undefined when it is not a date. */
export function parseWhen(text: string, today: Date): string | undefined {
  const t = text.trim().toLowerCase();
  const dm = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})(?:\s+(\d{4}))?$/.exec(t) ?? undefined;
  const md = /^([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/.exec(t) ?? undefined;
  let day: number | undefined;
  let mon: number | undefined;
  let year: number | undefined;
  if (dm) {
    day = Number(dm[1]);
    mon = MONTHS.indexOf(dm[2]!.slice(0, 3));
    year = dm[3] ? Number(dm[3]) : undefined;
  } else if (md) {
    day = Number(md[2]);
    mon = MONTHS.indexOf(md[1]!.slice(0, 3));
    year = md[3] ? Number(md[3]) : undefined;
  }
  if (day === undefined || mon === undefined || mon < 0 || day < 1 || day > 31) return undefined;
  const base = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  let y = year ?? today.getUTCFullYear();
  let ms = Date.UTC(y, mon, day);
  if (new Date(ms).getUTCDate() !== day) return undefined;
  if (year === undefined && ms < base) {
    y += 1;
    ms = Date.UTC(y, mon, day);
  }
  return new Date(ms).toISOString().slice(0, 10);
}

/** What the brief names. Empty text gives an empty result. */
export function parseBrief(text: string): BriefTokens {
  const t = text.trim().replace(/\s+/g, " ");
  if (!t) return {};
  const m = /^(?:sell|promote|get|market|boost|advertise|push)?\s*(.+?)(?:\s+to\s+(.+?))?(?:\s+in\s+(.+?))?(?:\s+(?:before|by|until|till)\s+(.+))?$/i.exec(t);
  if (!m) return {};
  const clean = (s: string | undefined) => {
    const v = s?.trim().replace(/[.,;]+$/, "");
    return v ? v : undefined;
  };
  return { product: clean(m[1]), who: clean(m[2]), where: clean(m[3]), when: clean(m[4]) };
}

/** The tokens in typing order with their text, for highlighting. Only those found. */
export function briefHighlights(text: string): Array<{ key: BriefTokenKey; text: string }> {
  const tokens = parseBrief(text);
  return (["product", "who", "where", "when"] as const).flatMap((key) => (tokens[key] ? [{ key, text: tokens[key]! }] : []));
}
