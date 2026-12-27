import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { fmtNum, setNumberLocale } from "./number-format";

/**
 * A1-20 census: no NEW bare `n.toLocaleString(...)` for a NUMBER in src. A number goes through `fmtNum` (lib/number-format.ts) so the person's
 * number format and the business country's locale apply on every page. A date or time call (`new Date(..).toLocaleString`, or any call carrying
 * date/time options) is a different formatter and is not counted. The allow-list holds the only pinned number formatters left, each with its why.
 */
const ALLOW: Record<string, string> = {
  "lib/pricing.ts": "pinned en-US on purpose: the public price page must read the same for every visitor and the server-rendered HTML must match the browser's",
};
// review round 2: judged on the call's OWN argument list (balanced parentheses), never a 300-character window that could swallow a date option of the next statement
const DATE_SHAPED = /dateStyle|timeStyle|\b(?:day|month|year|weekday|hour|minute|second|timeZone|hourCycle):|new Date\(/;
/** The two files that BUILD the number locale; everything else goes through them. */
const OWNERS = new Set(["lib/number-format.ts", "lib/locale.ts"]);

/** The text between the parentheses opening at `open`, across lines, or "" when it never closes within 12 lines. */
function argsFrom(lines: string[], lineNo: number, open: number): string {
  let depth = 0;
  let out = "";
  for (let l = lineNo; l < Math.min(lines.length, lineNo + 12); l++) {
    const text = l === lineNo ? lines[l]!.slice(open) : lines[l]!;
    for (const ch of text) {
      if (ch === "(") depth++;
      else if (ch === ")" && --depth === 0) return out;
      if (depth > 0) out += ch;
    }
    out += " ";
  }
  return out;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) out.push(p);
  }
  return out;
}

export function bareNumberCalls(root: string): string[] {
  const hits: string[] = [];
  for (const file of walk(root)) {
    const rel = file.slice(root.length + 1).replace(/\\/g, "/");
    if (ALLOW[rel] || OWNERS.has(rel)) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (/^\s*(\*|\/\/|\/\*)/.test(line)) return; // a comment naming it
      // every Intl.NumberFormat construction (any argument, with or without `new`) is a way round fmtNum; the two owner files are exempt
      for (const _m of line.matchAll(/\bIntl\.NumberFormat\(/g)) hits.push(`${rel}:${i + 1}`);
      for (const m of line.matchAll(/\.toLocaleString\(/g)) {
        if (/`toLocaleString\(\)`/.test(line)) continue;
        const open = m.index! + ".toLocaleString".length;
        const args = argsFrom(lines, i, open);
        const beforeCall = line.slice(0, m.index);
        if (DATE_SHAPED.test(args) || /new Date\(/.test(beforeCall) || /\b(date|dt|d|when|at|time)\b\s*$/i.test(beforeCall)) continue;
        hits.push(`${rel}:${i + 1}`);
      }
    });
  }
  return hits;
}

describe("one dashboard number formatter", () => {
  afterEach(() => setNumberLocale(undefined));

  it("no bare number .toLocaleString() is left in src", () => {
    expect(bareNumberCalls(join(__dirname, ".."))).toEqual([]);
  }, 60_000);

  it("the census catches a bare call (so it cannot pass vacuously)", () => {
    const dir = mkdtempSync(join(tmpdir(), "census-probe-"));
    try {
      writeFileSync(join(dir, "probe.ts"), "export const a = (1234).toLocaleString();\nexport const b = new Date().toLocaleString();\nexport const c = [new Intl.NumberFormat(\"en-US\").format(1), Intl.NumberFormat(loc).format(2)];\nexport const e = (5).toLocaleString(locale);\nexport const f = x.toLocaleString(undefined, { hour: \"2-digit\" });\nexport const g = (7).toLocaleString();\n");
      expect(bareNumberCalls(dir)).toEqual(["probe.ts:1", "probe.ts:3", "probe.ts:3", "probe.ts:4", "probe.ts:6"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("fmtNum follows the person's / business's locale", () => {
    setNumberLocale("en-IN");
    expect(fmtNum(1234567)).toBe("12,34,567");
    setNumberLocale("en-US");
    expect(fmtNum(1234567)).toBe("1,234,567");
  });
});
