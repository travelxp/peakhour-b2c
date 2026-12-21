import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The dashboard's first-load JS is held to a byte budget (npm run budget). These files sit on every dashboard page, so a static import of
// a heavy module here puts that module in the floor. Each is loaded by a dynamic import instead; this test pins that.
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const staticImport = (src: string, from: string) => new RegExp(`^import (?!type )[^;]*from "${from.replace(/[/.]/g, "\\$&")}"`, "m").test(src);

describe("dashboard shell keeps heavy modules out of the first load", () => {
  it("the sidebar setup badge reads the rules through the shell hook, not the Growth api module", () => {
    const s = read("src/hooks/use-growth-setup.ts");
    expect(staticImport(s, "@/lib/api/growth-v2")).toBe(false);
    expect(s).toContain("useGrowthV2RulesForShell");
  });
  it("growth-setup does not reach the ads channel helpers", () => {
    expect(staticImport(read("src/lib/growth-setup.ts"), "@/lib/growth-v2-setup")).toBe(false);
  });
  it("the sidebar loads the phone drawer on demand", () => {
    const s = read("src/components/ui/sidebar.tsx");
    expect(staticImport(s, "@/components/ui/sheet")).toBe(false);
    expect(s).toContain('import("@/components/ui/sidebar-mobile-sheet")');
  });
  it("the workspace switcher and the layout load their dialogs and storage meter on demand", () => {
    expect(staticImport(read("src/components/dashboard/workspace-switcher.tsx"), "@/components/upgrade/plan-limit-dialog")).toBe(false);
    expect(staticImport(read("src/app/(site)/dashboard/layout.tsx"), "@/components/dashboard/sidebar-storage-meter")).toBe(false);
  });
});
