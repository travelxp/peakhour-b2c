import type { HomeResponse, LearningResponse } from "@/lib/api/growth-v2";
import { figureValue, formatCount, formatDay } from "@/lib/growth-v2-figure";
import { PLATFORM_APPS, weeklyOutcomePoints } from "@/lib/growth-console";
import { downloadText } from "@/lib/download";

/**
 * Pure helpers behind What's working: the Tests table's Channel / Version A / Version B columns and "Download CSV". No React, so they are unit tested.
 * An absent figure is an empty cell or a dash, never a 0.
 */

type Experiment = LearningResponse["experiments"][number];
type Pattern = LearningResponse["creativePatterns"][number];

/** The Channel cell of a test: the apps behind its channel, or a dash for a row that is not a test of two versions. */
export function testChannel(e: Pick<Experiment, "test">): string {
  const t = e.test;
  if (!t) return "–";
  // One channel when both versions ran on it; across channels, each version's own, so the cell never names a channel a version was not on.
  return PLATFORM_APPS[t.channel ?? t.a.channel].label + (t.channel ? "" : ` and ${PLATFORM_APPS[t.b.channel].label}`);
}

/**
 * One version of a test in words: its name and what it had over the test ("38 orders", or "900 clicks" when the test was read on clicks because there
 * were too few results). The version that won says so. A row that is not a test has no versions.
 */
export function testVersion(e: Pick<Experiment, "test">, side: "a" | "b", unit: { one: string; many: string }): { name: string; figure: string; won: boolean } | undefined {
  const t = e.test;
  if (!t) return undefined;
  const v = side === "a" ? t.a : t.b;
  const n = t.measure === "clicks" ? v.clicks : v.results;
  return { name: v.label, figure: `${formatCount(n)} ${t.measure === "clicks" ? (n === 1 ? "click" : "clicks") : n === 1 ? unit.one : unit.many}`, won: side === "a" };
}

/**
 * One CSV cell. A TEXT cell that starts with =, +, - or @ (or a tab or return) would be run as a formula by a spreadsheet (a test or pattern name is the merchant's or the
 * model's words), so it is prefixed with an apostrophe and shows as text. A number is a number: a negative one stays unmarked.
 */
const cell = (v: string | number | null | undefined): string => {
  if (v === null || v === undefined) return "";
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const line = (cells: Array<string | number | null | undefined>) => cells.map(cell).join(",");

/** The days the home read covers, both inclusive (`home.window.to` is exclusive): the same words the file's window row and its name use. */
export function csvWindow(home: Pick<HomeResponse, "window">): { from: string; to: string } {
  const from = home.window.from.slice(0, 10);
  const end = Date.parse(`${home.window.to.slice(0, 10)}T00:00:00.000Z`);
  return { from, to: Number.isNaN(end) ? home.window.to.slice(0, 10) : new Date(end - 86_400_000).toISOString().slice(0, 10) };
}

/**
 * What "Download CSV" saves on What's working: the weekly line (with the prior line when compare is on), the tests, and what ads have in common, as
 * blank-line separated tables. The heatmap and the tiles are not tables of their own; the tiles are on the page and the heatmap is by weekday and part of day, so it
 * is the last table. An absent figure is an empty cell.
 */
export function workingCsv(args: {
  home: HomeResponse;
  learning: LearningResponse | undefined;
  unit: { one: string; many: string };
}): string {
  const { home, learning, unit } = args;
  const unitMany = unit.many;
  const out: string[] = [];
  const points = weeklyOutcomePoints(home);
  const hasPrior = points.some((p) => p.prior !== undefined);
  // The window row and the file name are the window the api answered (`home.window`, whole months for the ads figures on a month view), not the one the picker shows;
  // the weekly table is its own eight weeks ending where that window ends, so it says its own range.
  const w = csvWindow(home);
  out.push(line(["Window", `${w.from} to ${w.to}`]));
  if (points.length > 0) out.push(line(["Weeks shown", `${points[0]!.date} to ${w.to}`]));
  out.push("");
  out.push(line(["Week starting", `${unitMany} from ads`, ...(hasPrior ? ["Prior"] : [])]));
  for (const p of points) out.push(line([p.date, p.value, ...(hasPrior ? [p.prior] : [])]));
  if (learning) {
    out.push("");
    out.push(line(["Test", "Channel", "Version A", "Version A figure", "Version B", "Version B figure", "Started", "Result"]));
    for (const e of learning.experiments) {
      const a = testVersion(e, "a", unit);
      const b = testVersion(e, "b", unit);
      out.push(line([e.title, e.test ? testChannel(e) : "", a?.name, a?.figure, b?.name, b?.figure, e.startedAt ? formatDay(e.startedAt) : "", e.verdict ?? e.status]));
    }
    out.push("");
    out.push(line(["Pattern", "Format", "Source", `${unitMany} per 1,000 views`, "Cost per outcome", "Outcomes behind it"]));
    for (const p of learning.creativePatterns as Pattern[]) out.push(line([p.label, p.hookFormat, p.source === "yours" ? "Your ads" : "Playbook", figureValue(p.liftPer1k), figureValue(p.costPerOutcome), figureValue(p.n)]));
    out.push("");
    const h = learning.heatmap;
    out.push(line(["Credited " + unitMany, ...h.columns]));
    for (const row of h.rows) out.push(line([row, ...h.columns.map((c) => figureValue(h.cells.find((x) => x.row === row && x.column === c)?.figure))]));
  }
  return out.join("\n");
}

/**
 * Saves the CSV through the shared download helper (the anchor is in the page for the click and the object URL is released after a delay, so a slow browser still starts the download).
 * A byte-order mark leads the file so Excel reads the rupee sign and accents as UTF-8, not as its legacy code page.
 */
export function downloadWorkingCsv(csv: string, window: { from: string; to: string }): void {
  downloadText(`\uFEFF${csv}`, `whats-working-${window.from}-to-${window.to}.csv`, "text/csv;charset=utf-8");
}
