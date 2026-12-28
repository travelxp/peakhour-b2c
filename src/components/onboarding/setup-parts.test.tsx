import { existsSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BusinessExplainer } from "./business-explainer";
import { SETUP_STEPS, SetupSteps } from "./setup-parts";

const at = (pathname: string) => renderToStaticMarkup(<SetupSteps pathname={pathname} />);
const current = (out: string) => out.match(/<li aria-current="step"[^>]*>([\s\S]*?)<\/li>/)?.[1]?.replace(/<[^>]*>/g, "");

describe("the four onboarding steps", () => {
  it("each names a page that exists", () => {
    for (const s of SETUP_STEPS) expect(existsSync(path.join(process.cwd(), "src/app/(site)", s.path, "page.tsx")), s.path).toBe(true);
  });

  it("marks one current step, ticks the ones before it, and tells a phone the number", () => {
    SETUP_STEPS.forEach((s, i) => {
      const out = at(s.path);
      expect(out.match(/aria-current/g)).toHaveLength(1);
      expect(current(out)).toContain(s.label.replace("'", "&#x27;"));
      expect(out.match(/\(done\)/g) ?? []).toHaveLength(i);
      expect(out.replace(/<[^>]*>/g, "")).toContain(`Step ${i + 1} of 4`);
    });
  });

  it("an unknown page under onboarding counts as the first step", () => {
    expect(current(at("/onboarding"))).toContain("Tell us about you");
  });
});

// ★Open, it pushed the first step past a laptop's height (owner, 2026-12-28: no scroll on a laptop).
it("the Business explainer starts closed", () => {
  expect(renderToStaticMarkup(<BusinessExplainer />)).toMatch(/^<details(?![^>]*\sopen)[^>]*>/);
});
