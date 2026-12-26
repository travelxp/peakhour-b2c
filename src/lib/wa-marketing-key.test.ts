import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const importsOf = (src: string) => [...src.matchAll(/^import\s+(?!type\b)[^;]*?from\s+"([^"]+)"/gm)].map((m) => m[1]);

describe("the WhatsApp query key stays cheap to import (2026-12-26: it put 20 KB on the Offers page)", () => {
  it("the key's own file imports nothing", () => {
    expect(importsOf(read("src/lib/wa-marketing-key.ts"))).toEqual([]);
  });
  it.each(["src/hooks/use-commerce-autonomy.ts", "src/hooks/use-inbox-desk.ts"])("%s takes the key from its own file, never the whole WhatsApp hooks file", (p) => {
    const from = importsOf(read(p));
    expect(from).toContain("@/lib/wa-marketing-key");
    expect(from).not.toContain("@/hooks/use-wa-marketing");
  });
});
