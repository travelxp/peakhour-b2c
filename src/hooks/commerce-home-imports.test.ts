import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { importsStatically } from "@/lib/dashboard-floor-imports.test";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

// ★/dashboard/commerce went over its bundle baseline (+10%, 2026-12-23) because `use-commerce-console` imported `useRefreshKnowledge` from
// `use-knowledge-base`, which drags the whole knowledge-base layer (policies, benchmarks, publications, `knowledge-phase3`) into the Commerce home.
describe("the Commerce home's hooks stay off the knowledge-base layer", () => {
  it("use-commerce-console takes the refresh from its own small file", () => {
    const src = read("src/hooks/use-commerce-console.ts");
    expect(importsStatically(src, "@/hooks/use-knowledge-base")).toBe(false);
    expect(importsStatically(src, "@/lib/knowledge-phase3")).toBe(false);
  });
  it("the refresh file imports nothing from the knowledge-base layer", () => {
    const src = read("src/hooks/use-refresh-knowledge.ts");
    expect(importsStatically(src, "@/hooks/use-knowledge-base")).toBe(false);
    expect(importsStatically(src, "@/lib/knowledge-phase3")).toBe(false);
    expect(importsStatically(src, "@/lib/knowledge-base")).toBe(false);
  });
});
