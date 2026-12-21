import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The dashboard's first-load JS is held to a byte budget (npm run budget). These files sit on every dashboard page, so a static import of
// a heavy module here puts that module in the floor. Each is loaded by a dynamic import instead; this test pins that.
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

/**
 * True when `src` pulls `from` in statically: `import x from`, `import "from"` (side effect) or `export ... from`. `import type` and
 * `export type` are erased at build, so they do not count. One statement at a time: the pattern never crosses a `;` or a line that
 * starts a new statement, so files without semicolons are read correctly.
 */
export function importsStatically(src: string, from: string): boolean {
  const q = `["']${from.replace(/[/.\\^$*+?()[\]{}|-]/g, "\\$&")}["']`;
  const statements = src.split(/;|\n(?=\s*(?:import|export)\b)/);
  return statements.some((st) => {
    const t = st.trim();
    if (/^(import|export)\s+type\b/.test(t)) return false;
    if (new RegExp(`^import\\s+${q}`).test(t)) return true;
    return new RegExp(`^(import|export)\\b[^]*?\\bfrom\\s*${q}`).test(t);
  });
}

describe("importsStatically", () => {
  const m = "@/lib/api/growth-v2";
  it("catches the static forms", () => {
    expect(importsStatically(`import { a } from "${m}"`, m)).toBe(true);
    expect(importsStatically(`import a from '${m}';`, m)).toBe(true);
    expect(importsStatically(`import {\n  a,\n  b,\n} from "${m}"`, m)).toBe(true);
    expect(importsStatically(`import "${m}"`, m)).toBe(true);
    expect(importsStatically(`export { a } from "${m}"`, m)).toBe(true);
    expect(importsStatically(`export * from "${m}"`, m)).toBe(true);
  });
  it("ignores types, dynamic imports and other modules", () => {
    expect(importsStatically(`import type { A } from "${m}"`, m)).toBe(false);
    expect(importsStatically(`export type { A } from "${m}"`, m)).toBe(false);
    expect(importsStatically(`const x = () => import("${m}")`, m)).toBe(false);
    expect(importsStatically(`import { a } from "${m}-other"`, m)).toBe(false);
  });
  it("does not run on from one statement into the next when there are no semicolons", () => {
    expect(importsStatically(`import type { A } from "x"\nimport { b } from "y"\nconst z = "${m}"`, m)).toBe(false);
    expect(importsStatically(`import { b } from "y"\nimport type { A } from "${m}"`, m)).toBe(false);
    expect(importsStatically(`import { b } from "y"\nimport { c } from "${m}"`, m)).toBe(true);
  });
});

describe("dashboard shell keeps heavy modules out of the first load", () => {
  it("the sidebar setup badge reads the rules through the shell hook, not the Growth api module", () => {
    const s = read("src/hooks/use-growth-setup.ts");
    expect(importsStatically(s, "@/lib/api/growth-v2")).toBe(false);
    expect(s).toContain("useGrowthV2RulesForShell");
  });
  it("growth-setup does not reach the ads channel helpers", () => {
    expect(importsStatically(read("src/lib/growth-setup.ts"), "@/lib/growth-v2-setup")).toBe(false);
  });
  it("the sidebar loads the phone drawer on demand, and a failed load renders nothing", () => {
    const s = read("src/components/ui/sidebar.tsx");
    expect(importsStatically(s, "@/components/ui/sheet")).toBe(false);
    expect(importsStatically(s, "@/components/ui/sidebar-mobile-sheet")).toBe(false);
    expect(s).toContain("chunkOr(loadMobileSheet, MobileSidebarFallback)");
  });
  it("the workspace switcher and the layout load their widgets on demand, guarded against a failed chunk", () => {
    const w = read("src/components/dashboard/workspace-switcher.tsx");
    expect(importsStatically(w, "@/components/upgrade/plan-limit-dialog")).toBe(false);
    expect(w).toContain("chunkOr(loadPlanLimitDialog, ChunkFailedDialog)");
    const l = read("src/app/(site)/dashboard/layout.tsx");
    expect(importsStatically(l, "@/components/dashboard/sidebar-storage-meter")).toBe(false);
    expect(l).toContain("chunkOrNothing(() => import(\"@/components/dashboard/sidebar-storage-meter\")");
  });
});
