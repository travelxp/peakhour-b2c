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
const DATE_SHAPED = /dateStyle|timeStyle|\b(?:day|month|year|weekday|hour|minute|second|timeZone|hourCycle):|new Date\(/;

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
    if (ALLOW[rel]) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      // review round 1: a pinned `new Intl.NumberFormat("<literal>", ...)` is the same bypass; every such call on a line counts
      if (!/^\s*(\*|\/\/|\/\*)/.test(line)) for (const _m of line.matchAll(/new Intl\.NumberFormat\(\s*["'`]/g)) hits.push(`${rel}:${i + 1}`);
      if (!/\.toLocaleString\(/.test(line)) return;
      if (/^\s*(\*|\/\/|\/\*)/.test(line) || /`toLocaleString\(\)`/.test(line)) return; // a comment naming it
      const rest = lines.slice(i, i + 8).join(" ");
      const window = rest.slice(rest.indexOf(".toLocaleString("), rest.indexOf(".toLocaleString(") + 300).split(";")[0];
      const beforeCall = line.slice(0, line.indexOf(".toLocaleString("));
      if (DATE_SHAPED.test(window) || /new Date\(/.test(beforeCall) || /\b(date|dt|d|when|at|time)\b\s*$/i.test(beforeCall)) return;
      hits.push(`${rel}:${i + 1}`);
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
      writeFileSync(join(dir, "probe.ts"), "export const a = (1234).toLocaleString();\nexport const b = new Date().toLocaleString();\nexport const c = [new Intl.NumberFormat(\"en-US\").format(1), new Intl.NumberFormat('en').format(2)];\n");
      expect(bareNumberCalls(dir)).toEqual(["probe.ts:1", "probe.ts:3", "probe.ts:3"]);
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
