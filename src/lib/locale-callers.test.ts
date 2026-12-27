import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * ★NO DASHBOARD SCREEN CALLS THE RAW LOCALE FORMATTER (owner 2026-12-23). `lib/locale`'s `formatDate`, `formatDateTime` and `formatRelativeTime` answer in IST when given `null` and in the person's old personal zone when given
 * their preferences: wrong for every business outside India. Screens read dates through `useLocale()`, which formats in the BUSINESS's zone. Only `hooks/use-locale.ts` imports `lib/locale`.
 */
const ROOT = join(process.cwd(), "src");
const SCANNED = [join(ROOT, "app", "(site)", "dashboard"), join(ROOT, "components")];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

/** The files that import the raw formatters (by the alias or a relative path), with what they import. */
export function rawLocaleImporters(files: string[], read: (p: string) => string = (p) => readFileSync(p, "utf8")): string[] {
  return files.filter((f) => /from\s+["'](?:@\/lib\/locale|(?:\.{1,2}\/)+(?:lib\/)?locale)["']/.test(read(f)));
}

describe("dashboard code never calls the raw locale formatters", () => {
  it("no file under the dashboard or components imports lib/locale", () => {
    const files = SCANNED.flatMap((d) => walk(d));
    expect(files.length).toBeGreaterThan(100);
    expect(rawLocaleImporters(files).map((f) => f.slice(ROOT.length + 1))).toEqual([]);
  }, 60_000);

  it("the check sees an import (a mutant that re-adds one call is caught)", () => {
    const fake = (src: string) => rawLocaleImporters(["x.tsx"], () => src);
    expect(fake('import { formatDate } from "@/lib/locale";')).toEqual(["x.tsx"]);
    expect(fake('import { formatDate } from "../../lib/locale";')).toEqual(["x.tsx"]);
    expect(fake('import { useLocale } from "@/hooks/use-locale";')).toEqual([]);
  });
});

/**
 * ★NO SCREEN FORMATS A MOMENT WITHOUT A ZONE (owner 2026-12-23): `toLocaleDateString`, `toLocaleTimeString`, `toLocaleString` (with a date or time) and `new Intl.DateTimeFormat` answer in the BROWSER's zone unless
 * they are given a `timeZone`. A screen reads a merchant time through `useLocale()`, or `formatInBusinessZone` (`lib/zoned-format`), which carry the business's zone. This scans every non-test file under `src` for such a call
 * whose arguments name no `timeZone`; a new one fails. The files below are the ones that stay, each with its reason.
 */
const ZONE_LESS_ALLOWED: Record<string, string> = {
  "hooks/use-feedback-context.ts": "records the browser's own zone as a bug-report diagnostic; it is never shown as a merchant time",
  "lib/time-zones.ts": "detects the browser's zone for the picker's suggestion; it is never shown as a time",
  "lib/locale.ts": "the core formatter itself: the zone is in `opts` (built from the person's or the staff zone) before the call",
};

const CALL = /(toLocale(?:Date|Time)?String|Intl\.DateTimeFormat)\s*\(/g;

/** The line numbers of date or time calls in `source` whose arguments name no `timeZone`. */
export function zoneLessCalls(source: string): number[] {
  const lines: number[] = [];
  for (const m of source.matchAll(CALL)) {
    const start = m.index ?? 0;
    const open = start + m[0].length;
    let depth = 1;
    let j = open;
    while (j < source.length && depth > 0) {
      const c = source[j]!;
      if (c === '"' || c === "'" || c === "`") {
        j++;
        while (j < source.length && source[j] !== c) {
          if (source[j] === "\\") j++;
          j++;
        }
      } else if (c === "(") depth++;
      else if (c === ")") depth--;
      j++;
    }
    const args = source.slice(open, j - 1);
    const lineStart = source.lastIndexOf("\n", start) + 1;
    const lineText = source.slice(lineStart, source.indexOf("\n", start) === -1 ? undefined : source.indexOf("\n", start)).trim();
    if (/^(\/\/|\*|\/\*)/.test(lineText) || args.includes("timeZone")) continue;
    // a number formatter (toLocaleString on a figure) is not a moment: only a call that names a date or time part, or is a date/time method, counts
    const dateish = m[1] !== "toLocaleString" || /\b(day|month|hour|minute|weekday|dateStyle|timeStyle|year)\b/.test(args) || /(new Date\([^)]*\)|\bd|\bdate|\bat|\bwhen|Date)\s*\.$/.test(source.slice(Math.max(0, start - 40), start));
    if (!dateish) continue;
    lines.push(source.slice(0, start).split("\n").length);
  }
  return lines;
}

describe("no screen formats a moment without a zone", () => {
  it("every date or time call under src names a timeZone, except the files listed with a reason", () => {
    const files = walk(ROOT);
    expect(files.length).toBeGreaterThan(500);
    const bad = files
      .map((f) => ({ rel: f.slice(ROOT.length + 1).replace(/\\/g, "/"), lines: zoneLessCalls(readFileSync(f, "utf8")) }))
      .filter((x) => x.lines.length > 0 && !(x.rel in ZONE_LESS_ALLOWED))
      .map((x) => `${x.rel}:${x.lines.join(",")}`);
    expect(bad).toEqual([]);
  }, 120_000);

  it("every allowed file still has a zone-less call (a stale entry is removed)", () => {
    for (const rel of Object.keys(ZONE_LESS_ALLOWED)) expect(zoneLessCalls(readFileSync(join(ROOT, rel), "utf8")).length, rel).toBeGreaterThan(0);
  });

  it("the scan sees a zone-less call (a mutant that adds one is caught) and passes one that names its zone", () => {
    expect(zoneLessCalls('const a = new Date(x).toLocaleDateString("en-GB", { day: "numeric" });')).toEqual([1]);
    expect(zoneLessCalls("const a = new Date(x).toLocaleString();")).toEqual([1]);
    expect(zoneLessCalls('const a = new Intl.DateTimeFormat("en-GB", { hour: "numeric" }).format(d);')).toEqual([1]);
    expect(zoneLessCalls('const a = new Intl.DateTimeFormat("en-GB", { hour: "numeric", timeZone: tz }).format(d);')).toEqual([]);
    expect(zoneLessCalls("const n = (1500).toLocaleString();")).toEqual([]);
    expect(zoneLessCalls("// new Date(x).toLocaleDateString()")).toEqual([]);
  });
});
