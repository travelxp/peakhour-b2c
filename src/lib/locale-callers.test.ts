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
