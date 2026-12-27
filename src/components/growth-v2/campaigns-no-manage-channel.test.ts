import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "..", "..");
const read = (rel: string) => readFileSync(join(SRC, rel), "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)) out.push(p);
  }
  return out;
}

describe("Growth › Campaigns has no 'Manage a channel' section", () => {
  it("★the screen mounts no channel panel and says nothing about one", () => {
    const screen = read("components/growth-v2/campaigns-screen.tsx");
    expect(screen).not.toContain("CampaignManage");
    expect(screen).not.toContain("Manage a channel");
    expect(screen).not.toContain("manage-campaigns");
    expect(screen).toContain("<LeadFormCard />");
    expect(existsSync(join(SRC, "components/growth-v2/campaign-manage.tsx"))).toBe(false);
  });

  it("★the old per-channel panels and their dialogs are gone", () => {
    expect(existsSync(join(SRC, "app/(site)/dashboard/ads/_components"))).toBe(false);
  });

  it("★no source file links into the removed section or imports from it", () => {
    const bad = walk(SRC).filter((f) => {
      const t = readFileSync(f, "utf8");
      return /#manage-campaigns|dashboard\/ads\/_components|growth\/campaigns\?channel=/.test(t.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ""));
    });
    expect(bad.map((f) => f.slice(SRC.length + 1))).toEqual([]);
  });
});
