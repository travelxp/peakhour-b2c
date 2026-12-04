import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LEARNING_TABS, RULES_TABS, activeSubHref, growthNav, isNotSetUp, mandateStateOf, type MandateState } from "./growth-v2-nav";

const labels = (s: MandateState) => growthNav(s).map((i) => i.label);

describe("Growth nav", () => {
  it("is the screens in order, in the words the merchant sees (Console redesign: Home, Decisions, Campaigns, What's working, Goals)", () => {
    expect(labels("present")).toEqual(["Home", "Decisions", "Campaigns", "What's working", "Goals"]);
  });

  it("points each screen at its route", () => {
    expect(growthNav("present").map((i) => i.href)).toEqual([
      "/dashboard/growth",
      "/dashboard/growth/decisions",
      "/dashboard/growth/campaigns",
      "/dashboard/growth/working",
      "/dashboard/growth/goals",
    ]);
  });

  it.each<MandateState>(["absent", "not_built", "unknown"])("with the plan %s: only Get started and Campaigns (GM-2)", (state) => {
    expect(growthNav(state).map((i) => [i.href, i.label])).toEqual([
      ["/dashboard/growth", "Get started"],
      ["/dashboard/growth/campaigns", "Campaigns"],
    ]);
  });

  it("never shows First run, in any state: Get started starts it", () => {
    for (const s of ["present", "absent", "not_built", "unknown"] as const) {
      expect(labels(s)).not.toContain("First run");
      expect(growthNav(s).map((i) => i.href)).not.toContain("/dashboard/growth/start");
    }
  });

  it("hides every page that needs a plan until there is one", () => {
    for (const s of ["absent", "not_built", "unknown"] as const) {
      for (const gone of ["Decisions", "What's working", "Goals", "Home"]) expect(labels(s)).not.toContain(gone);
    }
  });

  it("only an answer of 'no plan' is not-set-up; loading and errors are not", () => {
    expect(isNotSetUp("absent")).toBe(true);
    expect(isNotSetUp("not_built")).toBe(true);
    expect(isNotSetUp("unknown")).toBe(false);
    expect(isNotSetUp("present")).toBe(false);
  });

  it("carries none of the pre-v2 or pre-redesign names", () => {
    const all = growthNav("present").map((i) => i.label);
    for (const gone of ["Outcomes", "Optimizer", "Ads", "Audiences", "Your Business", "Ad creatives", "Signals", "Guardrails", "Suggested actions", "Ad campaigns"]) expect(all).not.toContain(gone);
  });
});

describe("mandateStateOf", () => {
  it("reads a live result by whether it has a mandate", () => {
    expect(mandateStateOf({ preview: false, data: { mandate: { any: "thing" } } })).toBe("present");
    expect(mandateStateOf({ preview: false, data: {} })).toBe("absent");
  });

  it("calls a preview not_built even though the sample carries a mandate", () => {
    expect(mandateStateOf({ preview: true, data: { mandate: { sample: true } } })).toBe("not_built");
  });

  it("is unknown while the query has no result", () => {
    expect(mandateStateOf(undefined)).toBe("unknown");
  });
});

describe("activeSubHref", () => {
  const nav = growthNav("present");
  const at = (p: string) => activeSubHref(p, nav);

  it("lights the screen itself", () => {
    expect(at("/dashboard/growth")).toBe("/dashboard/growth");
    expect(at("/dashboard/growth/decisions")).toBe("/dashboard/growth/decisions");
    expect(at("/dashboard/growth/working")).toBe("/dashboard/growth/working");
  });

  it("lights Campaigns on the old ads page, the ad channels page and the pages that became its tabs", () => {
    for (const p of ["/dashboard/ads", "/dashboard/growth/channels", "/dashboard/growth/campaigns/tracking", "/dashboard/growth/rules/audiences/abc123", "/dashboard/growth/learning/creatives", "/dashboard/growth/learning/signals"]) {
      expect(at(p), p).toBe("/dashboard/growth/campaigns");
    }
  });

  it("lights What's working on the old Learning page, and Goals on the old limits pages", () => {
    expect(at("/dashboard/growth/learning")).toBe("/dashboard/growth/working");
    expect(at("/dashboard/growth/rules")).toBe("/dashboard/growth/goals");
    expect(at("/dashboard/growth/rules/business")).toBe("/dashboard/growth/goals");
  });

  it("does not light a sibling whose name merely starts the same", () => {
    expect(at("/dashboard/growthx")).toBeUndefined();
    expect(at("/dashboard/settings")).toBeUndefined();
  });
});

describe("the sub-tabs", () => {
  it("put the screen first and the moved pages after it", () => {
    expect(RULES_TABS.map((t) => t.label)).toEqual(["Guardrails", "Audiences", "Your Business"]);
    expect(LEARNING_TABS.map((t) => t.label)).toEqual(["What's working", "Ad creatives", "Signals"]);
  });

  it("light exactly one tab on each of their pages", () => {
    expect(activeSubHref("/dashboard/growth/rules", RULES_TABS)).toBe("/dashboard/growth/rules");
    expect(activeSubHref("/dashboard/growth/rules/audiences/x", RULES_TABS)).toBe("/dashboard/growth/rules/audiences");
    expect(activeSubHref("/dashboard/growth/learning/signals", LEARNING_TABS)).toBe("/dashboard/growth/learning/signals");
  });
});

// -- The deleted routes are gone ----------------------------------------------------

const SRC = path.resolve(__dirname, "..");
const DASH = path.join(SRC, "app", "(site)", "dashboard");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe("the retired Outcomes and Optimizer routes", () => {
  // The 120s timeouts below: each case walks all of src/. The cost is file I/O, not a hang; it took 31s under heavy
  // CPU load, past the earlier 30s. The assertions are unchanged.
  it("have no page left", { timeout: 120_000 }, () => {
    for (const dir of ["outcomes", "optimizer"]) expect(existsSync(path.join(DASH, dir)), `dashboard/${dir}`).toBe(false);
  });

  it("are linked from nowhere in src", { timeout: 120_000 }, () => {
    // Built from parts so this file does not match itself.
    const dead = [["dashboard", "outcomes"], ["dashboard", "optimizer"]].map((parts) => `/${parts.join("/")}`);
    const hits = walk(SRC)
      .filter((f) => !f.endsWith("growth-v2-nav.test.ts"))
      .flatMap((f) => {
        const text = readFileSync(f, "utf8");
        return dead.filter((d) => text.includes(d)).map((d) => `${path.relative(SRC, f)}: ${d}`);
      });
    expect(hits).toEqual([]);
  });

  it("left no reader of the four retired growth settings", { timeout: 120_000 }, () => {
    const retired = ["optimizerEnabled", "autonomyLevel", "weeklyBudgetEnvelope", "winTarget"];
    const hits = walk(SRC)
      .filter((f) => !f.endsWith("growth-v2-nav.test.ts") && !f.includes(`${path.sep}components${path.sep}blocks${path.sep}`))
      .flatMap((f) => {
        const text = readFileSync(f, "utf8");
        return retired.filter((r) => text.includes(r)).map((r) => `${path.relative(SRC, f)}: ${r}`);
      });
    // The v2 mirror names `autonomyLevel` on the first-run plan response, which is the new contract and not the retired setting.
    expect(hits.filter((h) => !h.startsWith(path.join("lib", "api", "growth-v2.ts")) && !h.includes("growth-v2-fixtures"))).toEqual([]);
  });

  it("moved the pre-v2 pages under Rules and Learning", () => {
    const g = path.join(DASH, "growth");
    for (const rel of ["rules/audiences", "rules/business", "learning/creatives", "learning/signals"]) {
      expect(existsSync(path.join(g, rel, "page.tsx")), rel).toBe(true);
    }
    for (const rel of ["audiences", "business", "creatives", "signals"]) expect(existsSync(path.join(g, rel)), `growth/${rel}`).toBe(false);
  });
});

describe("activeSubHref, before setup (GM-2)", () => {
  const nav = growthNav("absent");
  it("lights Get started on Growth home and the wizard", () => {
    expect(activeSubHref("/dashboard/growth", nav)).toBe("/dashboard/growth");
    expect(activeSubHref("/dashboard/growth/start", nav)).toBe("/dashboard/growth");
  });
  it("lights Campaigns on the ads hub", () => {
    expect(activeSubHref("/dashboard/ads", nav)).toBe("/dashboard/growth/campaigns");
  });
});
